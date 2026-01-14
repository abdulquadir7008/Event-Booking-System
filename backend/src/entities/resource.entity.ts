import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn, OneToMany, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { Organization } from './organization.entity';
import { EventResource } from './event-resource.entity';

export enum ResourceType {
  EXCLUSIVE = 'exclusive',
  SHAREABLE = 'shareable',
  CONSUMABLE = 'consumable'
}

export enum ResourceScope {
  ORGANIZATION = 'organization',
  GLOBAL = 'global'
}

@Entity('resources')
export class Resource {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', nullable: true })
  organizationId?: string;

  @ManyToOne(() => Organization, org => org.resources, { nullable: true })
  @JoinColumn({ name: 'organization_id' })
  organization?: Organization;

  @Column()
  name: string;

  @Column({ nullable: true })
  description?: string;

  @Column({ type: 'enum', enum: ResourceType })
  type: ResourceType;

  @Column({ type: 'enum', enum: ResourceScope, default: ResourceScope.ORGANIZATION })
  scope: ResourceScope;

  @Column({ name: 'max_concurrent_usage', nullable: true })
  maxConcurrentUsage?: number;

  @Column({ name: 'available_quantity', nullable: true })
  availableQuantity?: number;

  @Column({ type: 'jsonb', default: {} })
  metadata: Record<string, any>;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @OneToMany(() => EventResource, eventResource => eventResource.resource)
  eventResources: EventResource[];
}