import { Controller, Get, Query } from '@nestjs/common';
import { ReportingService } from './reporting.service';

@Controller('api/reports')
export class ReportingController {
  constructor(private readonly reportingService: ReportingService) {}

  @Get('double-booked-users')
  async getDoubleBookedUsers() {
    return this.reportingService.findDoubleBookedUsers();
  }

  @Get('resource-violations')
  async getResourceViolations() {
    return this.reportingService.findResourceViolations();
  }

  @Get('resource-utilization')
  async getResourceUtilization(@Query('organizationId') organizationId?: string) {
    return this.reportingService.getResourceUtilization(organizationId);
  }

  @Get('parent-event-violations')
  async getParentEventViolations() {
    return this.reportingService.findParentEventViolations();
  }

  @Get('external-attendee-report')
  async getExternalAttendeeReport(@Query('threshold') threshold: string = '50') {
    return this.reportingService.getExternalAttendeeReport(parseFloat(threshold));
  }
}
