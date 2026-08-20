import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import {
  THEME_ACCENTS,
  THEME_LANGS,
  THEME_CARD_STYLES,
  THEME_PRESETS,
  THEME_SECTION_KEYS,
  ThemeCardStyle,
  ThemePreset,
  ThemeSectionKey,
} from '../../schemas';

class ThemeCardOptionsDto {
  @IsBoolean()
  warranty: boolean;

  @IsBoolean()
  conditionBadge: boolean;

  @IsBoolean()
  stockStatus: boolean;

  @IsBoolean()
  specsPreview: boolean;
}

class ThemeSectionDto {
  @IsIn(THEME_SECTION_KEYS)
  key: ThemeSectionKey;

  @IsBoolean()
  visible: boolean;
}

/** Full theme replacement — the editor always sends the complete object. */
export class ThemeDto {
  @IsOptional()
  @IsBoolean()
  showNameOnBanner?: boolean;

  @IsIn(THEME_PRESETS)
  preset: ThemePreset;

  @IsOptional()
  @IsIn(THEME_LANGS)
  lang?: (typeof THEME_LANGS)[number];

  /** null = use the preset's default accent. */
  @IsOptional()
  @IsIn([...THEME_ACCENTS, null])
  accent?: string | null;

  @IsIn(THEME_CARD_STYLES)
  cardStyle: ThemeCardStyle;

  @ValidateNested()
  @Type(() => ThemeCardOptionsDto)
  cardOptions: ThemeCardOptionsDto;

  @IsArray()
  @ArrayMaxSize(THEME_SECTION_KEYS.length)
  @ValidateNested({ each: true })
  @Type(() => ThemeSectionDto)
  sections: ThemeSectionDto[];
}
