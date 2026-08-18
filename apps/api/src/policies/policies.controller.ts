import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard, AuthenticatedUser } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { PolicyRepository } from '../database/repositories/policy.repository';
import { ReembedService } from '../engine/reembed.service';
import { PolicyDocument } from '../schemas';
import { CreatePolicyDto } from './dto/create-policy.dto';
import { UpdatePolicyDto } from './dto/update-policy.dto';

@Controller('policies')
@UseGuards(JwtAuthGuard)
export class PoliciesController {
  constructor(
    private readonly policies: PolicyRepository,
    private readonly reembed: ReembedService,
  ) {}

  @Post()
  async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePolicyDto) {
    const policy = await this.policies.create(user.shopId, dto);
    this.reembed.entityChanged(user.shopId, policy._id.toString());
    return this.view(policy);
  }

  @Get()
  async list(@CurrentUser() user: AuthenticatedUser) {
    const entries = await this.policies.findAll(user.shopId);
    return entries.map((p) => this.view(p));
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdatePolicyDto,
  ) {
    const policy = await this.policies.updateById(user.shopId, id, dto);
    if (!policy) throw new NotFoundException('Policy not found');
    this.reembed.entityChanged(user.shopId, id);
    return this.view(policy);
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const policy = await this.policies.deleteById(user.shopId, id);
    if (!policy) throw new NotFoundException('Policy not found');
    // Hard-deleted → ingest drops its chunk.
    this.reembed.entityChanged(user.shopId, id);
    return { deleted: true };
  }

  private view(policy: PolicyDocument) {
    return {
      id: policy._id.toString(),
      title: policy.title,
      body: policy.body,
    };
  }
}
