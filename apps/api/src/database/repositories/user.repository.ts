import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../../schemas';

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  shopId: Types.ObjectId;
  role?: 'owner' | 'staff' | 'superadmin';
}

@Injectable()
export class UserRepository {
  constructor(
    @InjectModel(User.name) private readonly model: Model<User>,
  ) {}

  create(input: CreateUserInput): Promise<UserDocument> {
    return this.model.create(input);
  }

  findByEmail(email: string): Promise<UserDocument | null> {
    return this.model.findOne({ email: email.toLowerCase().trim() }).exec();
  }

  findById(userId: Types.ObjectId | string): Promise<UserDocument | null> {
    return this.model.findById(userId).exec();
  }
}
