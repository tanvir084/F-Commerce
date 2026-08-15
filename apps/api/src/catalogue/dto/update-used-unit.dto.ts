import { PartialType } from '@nestjs/mapped-types';
import { CreateUsedUnitDto } from './create-used-unit.dto';

export class UpdateUsedUnitDto extends PartialType(CreateUsedUnitDto) {}
