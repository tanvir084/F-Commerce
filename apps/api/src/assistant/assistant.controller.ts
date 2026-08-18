import {
  Body,
  Controller,
  Inject,
  Optional,
  Post,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Engine } from '@fcommerce/engine';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ShopRepository } from '../database/repositories/shop.repository';
import { ENGINE } from '../engine/engine.constants';

class AskDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  question: string;
}

/**
 * Streams the grounded answer as SSE over a POST response:
 *   data: {"delta":"..."}      (repeated)
 *   data: {"done":true,"sources":[{productId,name,pricePoisha,...}]}
 * The web client reads it with fetch + ReadableStream (EventSource can't POST).
 */
@Controller('assistant')
@UseGuards(JwtAuthGuard)
export class AssistantController {
  constructor(
    @Optional() @Inject(ENGINE) private readonly engine: Engine | null,
    private readonly shops: ShopRepository,
  ) {}

  @Post('ask')
  async ask(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AskDto,
    @Res() res: Response,
  ) {
    if (!this.engine?.llm) {
      throw new ServiceUnavailableException(
        'Assistant is not configured — set LLM_PROVIDER (and pull the model).',
      );
    }

    const shop = await this.shops.findById(user.shopId);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const send = (payload: unknown) =>
      res.write(`data: ${JSON.stringify(payload)}\n\n`);

    try {
      const { stream, sources } = await this.engine.answer({
        shopId: user.shopId,
        question: dto.question,
        styleRules: shop?.answerStyle || undefined,
      });

      for await (const delta of stream) {
        send({ delta });
      }

      send({
        done: true,
        sources: sources.map((s) => ({
          productId: s.entityId,
          name: s.meta.name ?? null,
          category: s.meta.category ?? null,
          condition: s.meta.condition ?? null,
          pricePoisha: s.meta.pricePoisha ?? null,
        })),
      });
    } catch (err) {
      send({ error: (err as Error).message });
    } finally {
      res.end();
    }
  }
}
