import { Entity, PrimaryGeneratedColumn, Column, ManyToOne, OneToMany, JoinColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { Organization } from './organization.entity';
import { Attendee } from './attendee.entity';
import { EventResource } from './event-resource.entity';

@Entity('events')
export class Event {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id' })
  organizationId: string;

  @ManyToOne(() => Organization, org => org.events)
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @Column({ name: 'parent_event_id', nullable: true })
  parentEventId?: string;

  @ManyToOne(() => Event, event => event.childEvents, { nullable: true })
  @JoinColumn({ name: 'parent_event_id' })
  parentEvent?: Event;

  @OneToMany(() => Event, event => event.parentEvent)
  childEvents: Event[];

  @Column()
  title: string;

  @Column({ nullable: true })
  description?: string;

  @Column({ name: 'start_time' })
  startTime: Date;

  @Column({ name: 'end_time' })
  endTime: Date;

  @Column({ default: 50 })
  capacity: number;

  @Column({ name: 'allow_external_attendees', default: false })
  allowExternalAttendees: boolean;

  @Column({ name: 'external_attendee_limit', nullable: true })
  externalAttendeeLimit?: number;

  @Column({ default: 'draft' })
  status: string;

  @Column({ type: 'jsonb', default: {} })
  metadata: Record<string, any>;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @Column({ name: 'deleted_at', nullable: true })
  deletedAt?: Date;

  @OneToMany(() => Attendee, attendee => attendee.event)
  attendees: Attendee[];

  @OneToMany(() => EventResource, eventResource => eventResource.event)
  eventResources: EventResource[];
}