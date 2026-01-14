import { Injectable, BadRequestException, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import { Event } from '../entities/event.entity';
import { Attendee } from '../entities/attendee.entity';
import { EventResource } from '../entities/event-resource.entity';
import { Resource, ResourceType } from '../entities/resource.entity';

export class CreateEventDto {
  organizationId: string;
  parentEventId?: string;
  title: string;
  description?: string;
  startTime: Date;
  endTime: Date;
  capacity: number;
  allowExternalAttendees?: boolean;
  externalAttendeeLimit?: number;
  status?: string;
}

export class RegisterAttendeeDto {
  eventId: string;
  userId?: string;
  externalEmail?: string;
  externalName?: string;
}

export class AllocateResourceDto {
  eventId: string;
  resourceId: string;
  quantityAllocated?: number;
  notes?: string;
}

@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(Event)
    private eventRepository: Repository<Event>,
    @InjectRepository(Attendee)
    private attendeeRepository: Repository<Attendee>,
    @InjectRepository(EventResource)
    private eventResourceRepository: Repository<EventResource>,
    @InjectRepository(Resource)
    private resourceRepository: Repository<Resource>,
  ) {}

  // =====================================================
  // EVENT CRUD OPERATIONS
  // =====================================================

  async createEvent(createEventDto: CreateEventDto): Promise<Event> {
    // Validate time range
    if (new Date(createEventDto.endTime) <= new Date(createEventDto.startTime)) {
      throw new BadRequestException('End time must be after start time');
    }

    // If parent event exists, validate time boundaries
    if (createEventDto.parentEventId) {
      const parentEvent = await this.eventRepository.findOne({
        where: { id: createEventDto.parentEventId }
      });

      if (!parentEvent) {
        throw new NotFoundException('Parent event not found');
      }

      if (
        new Date(createEventDto.startTime) < parentEvent.startTime ||
        new Date(createEventDto.endTime) > parentEvent.endTime
      ) {
        throw new BadRequestException(
          'Child event must be within parent event time boundaries'
        );
      }
    }

    const event = this.eventRepository.create({
      ...createEventDto,
      startTime: new Date(createEventDto.startTime),
      endTime: new Date(createEventDto.endTime),
    });

    return await this.eventRepository.save(event);
  }

  async findAllEvents(organizationId: string, includeDeleted = false): Promise<Event[]> {
    const query = this.eventRepository
      .createQueryBuilder('event')
      .leftJoinAndSelect('event.parentEvent', 'parentEvent')
      .leftJoinAndSelect('event.childEvents', 'childEvents')
      .leftJoinAndSelect('event.attendees', 'attendees')
      .where('event.organizationId = :organizationId', { organizationId });

    if (!includeDeleted) {
      query.andWhere('event.deletedAt IS NULL');
    }

    return await query
      .orderBy('event.startTime', 'ASC')
      .getMany();
  }

  async findEventById(id: string): Promise<Event> {
    const event = await this.eventRepository.findOne({
      where: { id },
      relations: ['parentEvent', 'childEvents', 'attendees', 'eventResources', 'eventResources.resource']
    });

    if (!event) {
      throw new NotFoundException(`Event with ID ${id} not found`);
    }

    return event;
  }

  async updateEvent(id: string, updateData: Partial<CreateEventDto>): Promise<Event> {
    const event = await this.findEventById(id);

    // Validate time changes if provided
    if (updateData.startTime || updateData.endTime) {
      const startTime = updateData.startTime ? new Date(updateData.startTime) : event.startTime;
      const endTime = updateData.endTime ? new Date(updateData.endTime) : event.endTime;

      if (endTime <= startTime) {
        throw new BadRequestException('End time must be after start time');
      }

      // Check parent event boundaries if applicable
      if (event.parentEventId) {
        const parentEvent = await this.eventRepository.findOne({
          where: { id: event.parentEventId }
        });

        if (parentEvent && (startTime < parentEvent.startTime || endTime > parentEvent.endTime)) {
          throw new BadRequestException(
            'Child event must be within parent event time boundaries'
          );
        }
      }
    }

    Object.assign(event, updateData);
    return await this.eventRepository.save(event);
  }

  async deleteEvent(id: string, soft = true): Promise<void> {
    const event = await this.findEventById(id);

    if (soft) {
      event.deletedAt = new Date();
      await this.eventRepository.save(event);
    } else {
      await this.eventRepository.remove(event);
    }
  }

  // =====================================================
  // ATTENDEE MANAGEMENT
  // =====================================================

  async registerAttendee(registerDto: RegisterAttendeeDto): Promise<Attendee> {
    const event = await this.findEventById(registerDto.eventId);

    // Validate that either userId or externalEmail is provided
    if (!registerDto.userId && !registerDto.externalEmail) {
      throw new BadRequestException('Either userId or externalEmail must be provided');
    }

    if (registerDto.userId && registerDto.externalEmail) {
      throw new BadRequestException('Cannot provide both userId and externalEmail');
    }

    // Check if external attendees are allowed
    if (registerDto.externalEmail && !event.allowExternalAttendees) {
      throw new BadRequestException('This event does not allow external attendees');
    }

    // Check capacity
    const currentAttendees = await this.attendeeRepository.count({
      where: { 
        eventId: registerDto.eventId,
        registrationStatus: 'registered'
      }
    });

    if (currentAttendees >= event.capacity) {
      throw new BadRequestException('Event is at full capacity');
    }

    // Check for duplicate registration
    const existingRegistration = await this.attendeeRepository.findOne({
      where: registerDto.userId 
        ? { eventId: registerDto.eventId, userId: registerDto.userId }
        : { eventId: registerDto.eventId, externalEmail: registerDto.externalEmail }
    });

    if (existingRegistration) {
      throw new ConflictException('User is already registered for this event');
    }

    // Check external attendee limit
    if (registerDto.externalEmail && event.externalAttendeeLimit) {
      const externalCount = await this.attendeeRepository.count({
        where: { 
          eventId: registerDto.eventId,
          externalEmail: Between('', 'zzz') // Simple way to count non-null emails
        }
      });

      if (externalCount >= event.externalAttendeeLimit) {
        throw new BadRequestException('External attendee limit reached');
      }
    }

    const attendee = this.attendeeRepository.create(registerDto);
    return await this.attendeeRepository.save(attendee);
  }

  async checkInAttendee(attendeeId: string): Promise<Attendee> {
    const attendee = await this.attendeeRepository.findOne({
      where: { id: attendeeId }
    });

    if (!attendee) {
      throw new NotFoundException('Attendee not found');
    }

    if (attendee.checkedInAt) {
      throw new BadRequestException('Attendee already checked in');
    }

    attendee.checkedInAt = new Date();
    attendee.registrationStatus = 'attended';
    return await this.attendeeRepository.save(attendee);
  }

  async cancelRegistration(attendeeId: string): Promise<void> {
    const attendee = await this.attendeeRepository.findOne({
      where: { id: attendeeId }
    });

    if (!attendee) {
      throw new NotFoundException('Attendee not found');
    }

    attendee.registrationStatus = 'cancelled';
    await this.attendeeRepository.save(attendee);
  }

  // =====================================================
  // RESOURCE ALLOCATION
  // =====================================================

  async allocateResource(allocateDto: AllocateResourceDto): Promise<EventResource> {
    const event = await this.findEventById(allocateDto.eventId);
    const resource = await this.resourceRepository.findOne({
      where: { id: allocateDto.resourceId }
    });

    if (!resource) {
      throw new NotFoundException('Resource not found');
    }

    if (!resource.isActive) {
      throw new BadRequestException('Resource is not active');
    }

    // Validate resource scope
    if (resource.scope === 'organization' && resource.organizationId !== event.organizationId) {
      throw new BadRequestException('Cannot allocate organization-scoped resource to events from other organizations');
    }

    // Check for conflicts based on resource type
    await this.validateResourceAllocation(event, resource, allocateDto.quantityAllocated || 1);

    // Check if already allocated
    const existing = await this.eventResourceRepository.findOne({
      where: { eventId: allocateDto.eventId, resourceId: allocateDto.resourceId }
    });

    if (existing) {
      throw new ConflictException('Resource already allocated to this event');
    }

    const eventResource = this.eventResourceRepository.create({
      ...allocateDto,
      quantityAllocated: allocateDto.quantityAllocated || 1
    });

    return await this.eventResourceRepository.save(eventResource);
  }

  private async validateResourceAllocation(
    event: Event,
    resource: Resource,
    quantityRequested: number
  ): Promise<void> {
    const overlappingEvents = await this.eventRepository
      .createQueryBuilder('event')
      .where('event.id != :eventId', { eventId: event.id })
      .andWhere('event.deletedAt IS NULL')
      .andWhere('event.status NOT IN (:...statuses)', { statuses: ['cancelled', 'draft'] })
      .andWhere(`tstzrange(event.start_time, event.end_time) && tstzrange(:startTime, :endTime)`, {
        startTime: event.startTime,
        endTime: event.endTime
      })
      .getMany();

    const overlappingEventIds = overlappingEvents.map(e => e.id);

    if (overlappingEventIds.length === 0) {
      return; // No conflicts possible
    }

    const overlappingAllocations = await this.eventResourceRepository
      .createQueryBuilder('er')
      .where('er.resourceId = :resourceId', { resourceId: resource.id })
      .andWhere('er.eventId IN (:...eventIds)', { eventIds: overlappingEventIds })
      .getMany();

    switch (resource.type) {
      case ResourceType.EXCLUSIVE:
        if (overlappingAllocations.length > 0) {
          throw new ConflictException(
            `Exclusive resource "${resource.name}" is already allocated to overlapping events`
          );
        }
        break;

      case ResourceType.SHAREABLE:
        if (!resource.maxConcurrentUsage) {
          throw new BadRequestException('Shareable resource must have maxConcurrentUsage defined');
        }
        
        const currentUsage = overlappingAllocations.length;
        if (currentUsage >= resource.maxConcurrentUsage) {
          throw new ConflictException(
            `Shareable resource "${resource.name}" has reached maximum concurrent usage (${resource.maxConcurrentUsage})`
          );
        }
        break;

      case ResourceType.CONSUMABLE:
        if (!resource.availableQuantity) {
          throw new BadRequestException('Consumable resource must have availableQuantity defined');
        }

        const totalAllocated = overlappingAllocations.reduce(
          (sum, alloc) => sum + alloc.quantityAllocated,
          0
        );

        if (totalAllocated + quantityRequested > resource.availableQuantity) {
          throw new ConflictException(
            `Insufficient quantity for consumable resource "${resource.name}". ` +
            `Available: ${resource.availableQuantity - totalAllocated}, Requested: ${quantityRequested}`
          );
        }
        break;
    }
  }

  async deallocateResource(eventId: string, resourceId: string): Promise<void> {
    const eventResource = await this.eventResourceRepository.findOne({
      where: { eventId, resourceId }
    });

    if (!eventResource) {
      throw new NotFoundException('Resource allocation not found');
    }

    await this.eventResourceRepository.remove(eventResource);
  }

  // =====================================================
  // ANALYTICS & INSIGHTS
  // =====================================================

  async getEventAnalytics(eventId: string) {
    const event = await this.findEventById(eventId);
    
    const [totalRegistered, checkedIn, externalAttendees] = await Promise.all([
      this.attendeeRepository.count({
        where: { eventId, registrationStatus: 'registered' }
      }),
      this.attendeeRepository.count({
        where: { eventId, registrationStatus: 'attended' }
      }),
      this.attendeeRepository.count({
        where: { 
          eventId,
          externalEmail: Between('', 'zzz')
        }
      })
    ]);

    const attendanceRate = totalRegistered > 0 
      ? (checkedIn / totalRegistered) * 100 
      : 0;

    const capacityUtilization = (totalRegistered / event.capacity) * 100;

    return {
      eventId: event.id,
      title: event.title,
      totalRegistered,
      checkedIn,
      externalAttendees,
      internalAttendees: totalRegistered - externalAttendees,
      attendanceRate: Math.round(attendanceRate * 100) / 100,
      capacityUtilization: Math.round(capacityUtilization * 100) / 100,
      remainingCapacity: event.capacity - totalRegistered,
      status: event.status
    };
  }

  async getUpcomingEvents(organizationId: string, limit = 10): Promise<Event[]> {
    return await this.eventRepository
      .createQueryBuilder('event')
      .where('event.organizationId = :organizationId', { organizationId })
      .andWhere('event.startTime > :now', { now: new Date() })
      .andWhere('event.deletedAt IS NULL')
      .andWhere('event.status = :status', { status: 'published' })
      .orderBy('event.startTime', 'ASC')
      .take(limit)
      .getMany();
  }

  async searchEvents(organizationId: string, searchTerm: string): Promise<Event[]> {
    return await this.eventRepository
      .createQueryBuilder('event')
      .where('event.organizationId = :organizationId', { organizationId })
      .andWhere('event.deletedAt IS NULL')
      .andWhere('(event.title ILIKE :search OR event.description ILIKE :search)', {
        search: `%${searchTerm}%`
      })
      .orderBy('event.startTime', 'DESC')
      .getMany();
  }
}