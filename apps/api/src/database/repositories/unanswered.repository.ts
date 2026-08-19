import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { UnansweredQuestion } from '../../schemas';
import { ShopId } from './shop.repository';

@Injectable()
export class UnansweredRepository {
  constructor(
    @InjectModel(UnansweredQuestion.name)
    private readonly model: Model<UnansweredQuestion>,
  ) {}

  record(shopId: ShopId, question: string): Promise<unknown> {
    return this.model.create({ shopId, question: question.slice(0, 500) });
  }

  /** Most frequent unanswered questions in the window (normalized text). */
  async top(
    shopId: ShopId,
    since: Date,
    limit = 5,
  ): Promise<Array<{ question: string; count: number }>> {
    const docs = await this.model
      .find({ shopId, createdAt: { $gte: since } })
      .sort({ createdAt: -1 })
      .limit(1000)
      .exec();

    const counts = new Map<string, { question: string; count: number }>();
    for (const doc of docs) {
      const key = doc.question.toLowerCase().replace(/\s+/g, ' ').trim();
      const entry = counts.get(key);
      if (entry) entry.count++;
      else counts.set(key, { question: doc.question, count: 1 });
    }
    return [...counts.values()]
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }
}
