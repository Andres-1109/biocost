import {
  IsIn,
  IsOptional,
  IsUUID,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isValidIsoDate } from '../../../common/utils/dates.js';

@ValidatorConstraint({ name: 'isoCalendarDate', async: false })
class IsoCalendarDate implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return typeof value === 'string' && isValidIsoDate(value);
  }
  defaultMessage() {
    return 'La fecha debe tener el formato AAAA-MM-DD y ser válida';
  }
}

export const DASHBOARD_SCOPES = ['ACTIVOS', 'TODOS'] as const;
export type DashboardScope = (typeof DASHBOARD_SCOPES)[number];

/**
 * Same filters for KPIs and every chart (HU-24/25). With `cycleId` the
 * dashboard covers that cycle (open or closed); otherwise it consolidates
 * the ACTIVE cycles (default) or every cycle of the company.
 */
export class DashboardQuery {
  @IsOptional()
  @IsUUID()
  cycleId?: string;

  @IsOptional()
  @IsIn(DASHBOARD_SCOPES)
  scope?: DashboardScope;

  /** Inclusive date range over transaction / consumption dates. */
  @IsOptional()
  @Validate(IsoCalendarDate)
  from?: string;

  @IsOptional()
  @Validate(IsoCalendarDate)
  to?: string;
}
