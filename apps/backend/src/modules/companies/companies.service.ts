import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { AuditAction } from '../audit-log/entities/audit-log.entity.js';
import { FileStorageService } from '../file-storage/file-storage.service.js';
import { UploadPurpose } from '../file-storage/upload-purposes.js';
import { UpdateCompanyDto } from './dto/update-company.dto.js';
import { Company } from './entities/company.entity.js';

export interface CompanyView {
  id: string;
  name: string;
  nit: string | null;
  address: string | null;
  phone: string | null;
  /** Short-lived signed URL, never the storage key. */
  logoUrl: string | null;
  updatedAt: Date;
}

/**
 * The NIT is sensitive, so audit entries only record that it changed, never
 * its value (the audit log is plain jsonb).
 */
const auditSnapshot = (company: Company) => ({
  name: company.name,
  address: company.address,
  phone: company.phone,
  logoKey: company.logoUrl,
  hasNit: company.nit !== null,
});

@Injectable()
export class CompaniesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly fileStorage: FileStorageService,
    private readonly audit: AuditLogService,
    @InjectRepository(Company)
    private readonly companies: Repository<Company>,
  ) {}

  /** Always the caller's own company; there is no way to name another one. */
  async getMine(membership: ActiveMembership): Promise<CompanyView> {
    const company = await this.companies.findOneBy({
      id: membership.companyId,
    });
    if (!company) throw new NotFoundException('Empresa no encontrada');
    return this.toView(company);
  }

  /** HU-09. */
  async updateMine(
    actor: ActiveMembership & { userId: string },
    dto: UpdateCompanyDto,
  ): Promise<CompanyView> {
    if (dto.logoUrl) {
      // Only a key issued to THIS company for a logo can be stored.
      const valid = this.fileStorage.isValidKey(
        dto.logoUrl,
        UploadPurpose.COMPANY_LOGO,
        actor.companyId,
      );
      if (!valid) throw new BadRequestException('El logo no es válido');
    }

    const company = await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(Company);
      const current = await repository.findOneBy({ id: actor.companyId });
      if (!current) throw new NotFoundException('Empresa no encontrada');

      const before = auditSnapshot(current);
      const nitChanged = dto.nit !== undefined && dto.nit !== current.nit;

      if (dto.name !== undefined) current.name = dto.name;
      if (dto.nit !== undefined) current.nit = dto.nit;
      if (dto.address !== undefined) current.address = dto.address;
      if (dto.phone !== undefined) current.phone = dto.phone;
      if (dto.logoUrl !== undefined) current.logoUrl = dto.logoUrl;

      const saved = await repository.save(current);
      await this.audit.log(
        {
          userId: actor.userId,
          companyId: saved.id,
          action: AuditAction.UPDATE,
          entityName: 'Company',
          entityId: saved.id,
          previousValue: before,
          newValue: { ...auditSnapshot(saved), nitChanged },
        },
        manager,
      );
      return saved;
    });

    return this.toView(company);
  }

  private async toView(company: Company): Promise<CompanyView> {
    return {
      id: company.id,
      name: company.name,
      nit: company.nit,
      address: company.address,
      phone: company.phone,
      logoUrl: await this.fileStorage.resolveDownloadUrl(company.logoUrl),
      updatedAt: company.updatedAt,
    };
  }
}
