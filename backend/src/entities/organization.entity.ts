import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, OneToMany } from 'typeorm';
import { User } from './user.entity';
import { Event } from './event.entity';
import { Resource } from './resource.entity';

@Entity('organizations')
export class Organization {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ unique: true })
  slug: string;

  @Column({ default: 'UTC' })
  timezone: string;

  @Column({ name: 'max_events', default: 100 })
  maxEvents: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @Column({ name: 'deleted_at', nullable: true })
  deletedAt?: Date;

  @OneToMany(() => User, user => user.organization)
  users: User[];

  @OneToMany(() => Event, event => event.organization)
  events: Event[];

  @OneToMany(() => Resource, resource => resource.organization)
  resources: Resource[];
}