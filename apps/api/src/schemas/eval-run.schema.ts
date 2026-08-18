import { Prop, Schema, SchemaFactory, raw } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type EvalRunDocument = HydratedDocument<EvalRun>;

export const EVAL_RUN_STATUSES = ['running', 'done', 'failed'] as const;
export type EvalRunStatus = (typeof EVAL_RUN_STATUSES)[number];

/** One execution of the eval dataset against answer() (Week 6). */
@Schema({ timestamps: true })
export class EvalRun {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Shop', required: true, index: true })
  shopId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: EVAL_RUN_STATUSES, default: 'running' })
  status: EvalRunStatus;

  @Prop(
    raw({
      done: { type: Number, default: 0 },
      total: { type: Number, default: 0 },
    }),
  )
  progress: { done: number; total: number };

  /** 0..1, set when done. */
  @Prop({ type: Number, default: null })
  passRate: number | null;

  @Prop({ default: 0 })
  passed: number;

  @Prop({ default: 0 })
  failed: number;

  /** e.g. "ollama:gemma3:4b" — makes provider comparisons visible in trends. */
  @Prop()
  llmId?: string;

  @Prop()
  embeddingId?: string;

  /** Which dataset file was used (sample vs real). */
  @Prop()
  datasetFile?: string;

  /** EvalCaseResult[] from the engine — stored verbatim for the diff view. */
  @Prop({ type: [SchemaTypes.Mixed], default: [] })
  cases: unknown[];

  @Prop({ type: String, default: null })
  error: string | null;

  @Prop()
  finishedAt?: Date;
}

export const EvalRunSchema = SchemaFactory.createForClass(EvalRun);
