import { Controller, Get, Post, Put, Delete, Body, Param, Query, HttpCode, HttpStatus } from '@nestjs/common';
import { EventsService, CreateEventDto, RegisterAttendeeDto, AllocateResourceDto } from './events.service';

@Controller('api/events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
  async create(@Body() createEventDto: CreateEventDto) {
    return this.eventsService.createEvent(createEventDto);
  }

  @Get()
  async findAll(@Query('organizationId') organizationId: string) {
    return this.eventsService.findAllEvents(organizationId);
  }

  @Get('upcoming')
  async getUpcoming(
    @Query('organizationId') organizationId: string,
    @Query('limit') limit?: string
  ) {
    return this.eventsService.getUpcomingEvents(
      organizationId,
      limit ? parseInt(limit) : 10
    );
  }

  @Get('search')
  async search(
    @Query('organizationId') organizationId: string,
    @Query('q') searchTerm: string
  ) {
    return this.eventsService.searchEvents(organizationId, searchTerm);
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.eventsService.findEventById(id);
  }

  @Get(':id/analytics')
  async getAnalytics(@Param('id') id: string) {
    return this.eventsService.getEventAnalytics(id);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() updateData: Partial<CreateEventDto>
  ) {
    return this.eventsService.updateEvent(id, updateData);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id') id: string) {
    await this.eventsService.deleteEvent(id);
  }

  @Post('attendees')
  async registerAttendee(@Body() registerDto: RegisterAttendeeDto) {
    return this.eventsService.registerAttendee(registerDto);
  }

  @Put('attendees/:id/check-in')
  async checkIn(@Param('id') attendeeId: string) {
    return this.eventsService.checkInAttendee(attendeeId);
  }

  @Delete('attendees/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancelRegistration(@Param('id') attendeeId: string) {
    await this.eventsService.cancelRegistration(attendeeId);
  }

  @Post('resources/allocate')
  async allocateResource(@Body() allocateDto: AllocateResourceDto) {
    return this.eventsService.allocateResource(allocateDto);
  }

  @Delete(':eventId/resources/:resourceId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deallocateResource(
    @Param('eventId') eventId: string,
    @Param('resourceId') resourceId: string
  ) {
    await this.eventsService.deallocateResource(eventId, resourceId);
  }
}