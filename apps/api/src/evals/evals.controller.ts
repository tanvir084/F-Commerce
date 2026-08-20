import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { EvalsService } from './evals.service';

class StartRunDto {
  /** Run only the first N cases — a full local-LLM run takes ~30-60 min. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

// A full eval run is heavy; a handful per hour is plenty.
@Throttle({ default: { limit: 10, ttl: 60_000 } })
@Controller('evals')
@UseGuards(JwtAuthGuard)
export class EvalsController {
  constructor(private readonly evals: EvalsService) {}

  @Get('dataset')
  dataset() {
    return this.evals.datasetInfo();
  }

  @Post('run')
  start(@CurrentUser() user: AuthenticatedUser, @Body() dto: StartRunDto) {
    return this.evals.startRun(user.shopId, dto.limit);
  }

  @Get('runs')
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.evals.listRuns(user.shopId);
  }

  @Get('runs/:id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.evals.getRun(user.shopId, id);
  }
}
