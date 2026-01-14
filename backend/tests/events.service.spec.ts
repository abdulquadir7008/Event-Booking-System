import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventsService } from '../src/events/events.service';
import { Event } from '../src/entities/event.entity';
import { Attendee } from '../src/entities/attendee.entity';
import { EventResource } from '../src/entities/event-resource.entity';
import { Resource, ResourceType, ResourceScope } from '../src/entities/resource.entity';
import { BadRequestException, ConflictException } from '@nestjs/common';

describe('EventsService', () => {
  let service: EventsService;
  let eventRepository: Repository<Event>;
  let attendeeRepository: Repository<Attendee>;
  let resourceRepository: Repository<Resource>;
  let eventResourceRepository: Repository<EventResource>;

  const mockEventRepository = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
    remove: jest.fn(),
  };

  const mockAttendeeRepository = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    count: jest.fn(),
  };

  const mockResourceRepository = {
    findOne: jest.fn(),
  };

  const mockEventResourceRepository = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    remove: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsService,
        {
          provide: getRepositoryToken(Event),
          useValue: mockEventRepository,
        },
        {
          provide: getRepositoryToken(Attendee),
          useValue: mockAttendeeRepository,
        },
        {
          provide: getRepositoryToken(Resource),
          useValue: mockResourceRepository,
        },
        {
          provide: getRepositoryToken(EventResource),
          useValue: mockEventResourceRepository,
        },
      ],
    }).compile();

    service = module.get<EventsService>(EventsService);
    eventRepository = module.get<Repository<Event>>(getRepositoryToken(Event));
    attendeeRepository = module.get<Repository<Attendee>>(getRepositoryToken(Attendee));
    resourceRepository = module.get<Repository<Resource>>(getRepositoryToken(Resource));
    eventResourceRepository = module.get<Repository<EventResource>>(getRepositoryToken(EventResource));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createEvent', () => {
    it('should create an event successfully', async () => {
      const createDto = {
        organizationId: 'org-1',
        title: 'Test Event',
        startTime: new Date('2026-02-01T10:00:00Z'),
        endTime: new Date('2026-02-01T12:00:00Z'),
        capacity: 50,
      };

      const savedEvent = { id: 'event-1', ...createDto };
      mockEventRepository.create.mockReturnValue(createDto);
      mockEventRepository.save.mockResolvedValue(savedEvent);

      const result = await service.createEvent(createDto);

      expect(result).toEqual(savedEvent);
      expect(mockEventRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: createDto.organizationId,
          title: createDto.title,
        })
      );
    });

    it('should throw BadRequestException if end time is before start time', async () => {
      const createDto = {
        organizationId: 'org-1',
        title: 'Invalid Event',
        startTime: new Date('2026-02-01T12:00:00Z'),
        endTime: new Date('2026-02-01T10:00:00Z'),
        capacity: 50,
      };

      await expect(service.createEvent(createDto)).rejects.toThrow(
        BadRequestException
      );
    });

    it('should validate parent event boundaries', async () => {
      const parentEvent = {
        id: 'parent-1',
        startTime: new Date('2026-02-01T09:00:00Z'),
        endTime: new Date('2026-02-01T17:00:00Z'),
      };

      const createDto = {
        organizationId: 'org-1',
        parentEventId: 'parent-1',
        title: 'Child Event',
        startTime: new Date('2026-02-01T08:00:00Z'), // Before parent
        endTime: new Date('2026-02-01T11:00:00Z'),
        capacity: 50,
      };

      mockEventRepository.findOne.mockResolvedValue(parentEvent);

      await expect(service.createEvent(createDto)).rejects.toThrow(
        BadRequestException
      );
    });
  });

  describe('registerAttendee', () => {
    const mockEvent = {
      id: 'event-1',
      capacity: 50,
      allowExternalAttendees: true,
      externalAttendeeLimit: 20,
    };

    beforeEach(() => {
      mockEventRepository.findOne.mockResolvedValue(mockEvent);
    });

    it('should register an internal attendee', async () => {
      const registerDto = {
        eventId: 'event-1',
        userId: 'user-1',
      };

      mockAttendeeRepository.count.mockResolvedValue(25);
      mockAttendeeRepository.findOne.mockResolvedValue(null);
      mockAttendeeRepository.create.mockReturnValue(registerDto);
      mockAttendeeRepository.save.mockResolvedValue({
        id: 'attendee-1',
        ...registerDto,
      });

      const result = await service.registerAttendee(registerDto);

      expect(result).toHaveProperty('id', 'attendee-1');
      expect(mockAttendeeRepository.save).toHaveBeenCalled();
    });

    it('should register an external attendee', async () => {
      const registerDto = {
        eventId: 'event-1',
        externalEmail: 'guest@example.com',
        externalName: 'Guest User',
      };

      mockAttendeeRepository.count
        .mockResolvedValueOnce(25) // Total count
        .mockResolvedValueOnce(10); // External count

      mockAttendeeRepository.findOne.mockResolvedValue(null);
      mockAttendeeRepository.create.mockReturnValue(registerDto);
      mockAttendeeRepository.save.mockResolvedValue({
        id: 'attendee-2',
        ...registerDto,
      });

      const result = await service.registerAttendee(registerDto);

      expect(result).toHaveProperty('externalEmail', registerDto.externalEmail);
    });

    it('should throw error when capacity is full', async () => {
      const registerDto = {
        eventId: 'event-1',
        userId: 'user-2',
      };

      mockAttendeeRepository.count.mockResolvedValue(50); // At capacity

      await expect(service.registerAttendee(registerDto)).rejects.toThrow(
        BadRequestException
      );
    });

    it('should prevent duplicate registration', async () => {
      const registerDto = {
        eventId: 'event-1',
        userId: 'user-1',
      };

      mockAttendeeRepository.count.mockResolvedValue(25);
      mockAttendeeRepository.findOne.mockResolvedValue({
        id: 'existing-attendee',
        ...registerDto,
      });

      await expect(service.registerAttendee(registerDto)).rejects.toThrow(
        ConflictException
      );
    });

    it('should enforce external attendee limit', async () => {
      const registerDto = {
        eventId: 'event-1',
        externalEmail: 'guest@example.com',
      };

      mockAttendeeRepository.count
        .mockResolvedValueOnce(30) // Total count
        .mockResolvedValueOnce(20); // External count (at limit)

      mockAttendeeRepository.findOne.mockResolvedValue(null);

      await expect(service.registerAttendee(registerDto)).rejects.toThrow(
        BadRequestException
      );
    });
  });

  describe('allocateResource', () => {
    const mockEvent = {
      id: 'event-1',
      organizationId: 'org-1',
      startTime: new Date('2026-02-01T10:00:00Z'),
      endTime: new Date('2026-02-01T12:00:00Z'),
    };

    beforeEach(() => {
      mockEventRepository.findOne.mockResolvedValue(mockEvent);
    });

    it('should allocate an exclusive resource', async () => {
      const mockResource = {
        id: 'resource-1',
        name: 'Conference Room A',
        type: ResourceType.EXCLUSIVE,
        scope: ResourceScope.ORGANIZATION,
        organizationId: 'org-1',
        isActive: true,
      };

      const allocateDto = {
        eventId: 'event-1',
        resourceId: 'resource-1',
      };

      mockResourceRepository.findOne.mockResolvedValue(mockResource);
      mockEventRepository.createQueryBuilder.mockReturnValue({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([]),
      });
      mockEventResourceRepository.findOne.mockResolvedValue(null);
      mockEventResourceRepository.create.mockReturnValue(allocateDto);
      mockEventResourceRepository.save.mockResolvedValue({
        id: 'allocation-1',
        ...allocateDto,
      });

      const result = await service.allocateResource(allocateDto);

      expect(result).toHaveProperty('id', 'allocation-1');
    });

    it('should prevent allocation of inactive resources', async () => {
      const mockResource = {
        id: 'resource-1',
        isActive: false,
      };

      const allocateDto = {
        eventId: 'event-1',
        resourceId: 'resource-1',
      };

      mockResourceRepository.findOne.mockResolvedValue(mockResource);

      await expect(service.allocateResource(allocateDto)).rejects.toThrow(
        BadRequestException
      );
    });

    it('should prevent cross-organization resource allocation', async () => {
      const mockResource = {
        id: 'resource-1',
        scope: ResourceScope.ORGANIZATION,
        organizationId: 'org-2', // Different org
        isActive: true,
      };

      const allocateDto = {
        eventId: 'event-1',
        resourceId: 'resource-1',
      };

      mockResourceRepository.findOne.mockResolvedValue(mockResource);

      await expect(service.allocateResource(allocateDto)).rejects.toThrow(
        BadRequestException
      );
    });

    it('should prevent double allocation of same resource', async () => {
      const mockResource = {
        id: 'resource-1',
        scope: ResourceScope.ORGANIZATION,
        organizationId: 'org-1',
        isActive: true,
      };

      const allocateDto = {
        eventId: 'event-1',
        resourceId: 'resource-1',
      };

      mockResourceRepository.findOne.mockResolvedValue(mockResource);
      mockEventResourceRepository.findOne.mockResolvedValue({
        id: 'existing-allocation',
        ...allocateDto,
      });

      await expect(service.allocateResource(allocateDto)).rejects.toThrow(
        ConflictException
      );
    });
  });
});