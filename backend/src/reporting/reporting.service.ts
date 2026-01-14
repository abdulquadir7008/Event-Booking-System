import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Event } from '../entities/event.entity';

export interface DoubleBookedUser {
  userId: string;
  fullName: string;
  email: string;
  organizationName: string;
  conflictCount: number;
  totalOverlapHours: number;
  conflicts: Array<{
    event1: { id: string; title: string; start: Date; end: Date };
    event2: { id: string; title: string; start: Date; end: Date };
    overlapHours: number;
  }>;
}

export interface ResourceViolation {
  resourceId: string;
  resourceName: string;
  violationType: 'EXCLUSIVE_DOUBLE_BOOKED' | 'SHAREABLE_OVER_ALLOCATED' | 'CONSUMABLE_EXCEEDED';
  violatingEvents: any;
}

export interface ResourceUtilization {
  organizationName: string;
  resourceName: string;
  resourceType: string;
  scope: string;
  totalEvents: number;
  totalHours: number;
  avgHoursPerEvent: number;
  medianHoursPerEvent: number;
  peakConcurrentUsage: number;
  totalTimeSpanHours: number;
  utilizationPercentage: number;
  utilizationCategory: 'UNDERUTILIZED' | 'MODERATE' | 'HIGH_USAGE';
  firstUsage: Date;
  lastUsage: Date;
}

export interface ParentEventViolation {
  parentId: string;
  parentTitle: string;
  parentStart: Date;
  parentEnd: Date;
  violationCount: number;
  violations: Array<{
    childId: string;
    childTitle: string;
    childStart: Date;
    childEnd: Date;
    violationType: string;
    violationHours: number;
    nestingLevel: number;
  }>;
}

export interface ExternalAttendeeReport {
  organizationName: string;
  eventId: string;
  eventTitle: string;
  startTime: Date;
  endTime: Date;
  capacity: number;
  internalCount: number;
  externalCount: number;
  totalCount: number;
  externalPercentage: number;
  externalAttendeeLimit?: number;
  violationType: 'LIMIT_EXCEEDED' | 'EXCEEDS_50_PERCENT' | 'MORE_EXTERNAL_THAN_INTERNAL';
  overage: number;
  rankInOrg: number;
  orgTotalViolations: number;
  orgAvgExternalPct: number;
}

@Injectable()
export class ReportingService {
  constructor(
    @InjectRepository(Event)
    private eventRepository: Repository<Event>,
  ) {}

  async findDoubleBookedUsers(): Promise<DoubleBookedUser[]> {
    const query = `
      WITH user_events AS (
        SELECT 
          a.user_id,
          u.full_name,
          u.email,
          u.organization_id,
          o.name as organization_name,
          e.id as event_id,
          e.title as event_title,
          e.start_time,
          e.end_time,
          tstzrange(e.start_time, e.end_time) as event_range
        FROM attendees a
        JOIN users u ON a.user_id = u.id
        JOIN events e ON a.event_id = e.id
        JOIN organizations o ON u.organization_id = o.id
        WHERE a.user_id IS NOT NULL
          AND a.registration_status != 'cancelled'
          AND e.deleted_at IS NULL
          AND e.status NOT IN ('cancelled', 'draft')
      ),
      overlapping_events AS (
        SELECT 
          ue1.user_id,
          ue1.full_name,
          ue1.email,
          ue1.organization_name,
          ue1.event_id as event_1_id,
          ue1.event_title as event_1_title,
          ue1.start_time as event_1_start,
          ue1.end_time as event_1_end,
          ue2.event_id as event_2_id,
          ue2.event_title as event_2_title,
          ue2.start_time as event_2_start,
          ue2.end_time as event_2_end,
          EXTRACT(EPOCH FROM (
            LEAST(ue1.end_time, ue2.end_time) - 
            GREATEST(ue1.start_time, ue2.start_time)
          )) / 3600 as overlap_hours
        FROM user_events ue1
        JOIN user_events ue2 ON 
          ue1.user_id = ue2.user_id 
          AND ue1.event_id < ue2.event_id
          AND ue1.event_range && ue2.event_range
      )
      SELECT 
        user_id,
        full_name,
        email,
        organization_name,
        COUNT(*) as conflict_count,
        ROUND(SUM(overlap_hours)::numeric, 2) as total_overlap_hours,
        json_agg(
          json_build_object(
            'event1', json_build_object('id', event_1_id, 'title', event_1_title, 'start', event_1_start, 'end', event_1_end),
            'event2', json_build_object('id', event_2_id, 'title', event_2_title, 'start', event_2_start, 'end', event_2_end),
            'overlapHours', ROUND(overlap_hours::numeric, 2)
          )
          ORDER BY event_1_start
        ) as conflicts
      FROM overlapping_events
      GROUP BY user_id, full_name, email, organization_name
      ORDER BY conflict_count DESC, total_overlap_hours DESC
    `;

    const result = await this.eventRepository.query(query);
    return result.map(row => ({
      userId: row.user_id,
      fullName: row.full_name,
      email: row.email,
      organizationName: row.organization_name,
      conflictCount: parseInt(row.conflict_count),
      totalOverlapHours: parseFloat(row.total_overlap_hours),
      conflicts: row.conflicts
    }));
  }

  async findResourceViolations(): Promise<ResourceViolation[]> {
    const query = `
      WITH resource_allocations AS (
        SELECT 
          r.id as resource_id,
          r.name as resource_name,
          r.type as resource_type,
          r.scope,
          r.max_concurrent_usage,
          r.available_quantity,
          e.id as event_id,
          e.title as event_title,
          e.organization_id,
          e.start_time,
          e.end_time,
          er.quantity_allocated,
          tstzrange(e.start_time, e.end_time) as time_range
        FROM resources r
        JOIN event_resources er ON r.id = er.resource_id
        JOIN events e ON er.event_id = e.id
        WHERE e.deleted_at IS NULL
          AND e.status NOT IN ('cancelled', 'draft')
          AND r.is_active = true
      ),
      exclusive_conflicts AS (
        SELECT 
          ra1.resource_id,
          ra1.resource_name,
          'EXCLUSIVE_DOUBLE_BOOKED' as violation_type,
          json_agg(
            json_build_object(
              'eventId', ra1.event_id,
              'eventTitle', ra1.event_title,
              'startTime', ra1.start_time,
              'endTime', ra1.end_time
            )
          ) as violating_events
        FROM resource_allocations ra1
        JOIN resource_allocations ra2 ON 
          ra1.resource_id = ra2.resource_id
          AND ra1.event_id < ra2.event_id
          AND ra1.time_range && ra2.time_range
        WHERE ra1.resource_type = 'exclusive'
        GROUP BY ra1.resource_id, ra1.resource_name
      ),
      consumable_conflicts AS (
        SELECT 
          resource_id,
          resource_name,
          'CONSUMABLE_EXCEEDED' as violation_type,
          json_build_object(
            'totalAllocated', total_allocated,
            'availableQuantity', available_quantity,
            'overage', total_allocated - available_quantity,
            'events', events
          ) as violating_events
        FROM (
          SELECT 
            ra.resource_id,
            ra.resource_name,
            ra.available_quantity,
            SUM(ra.quantity_allocated) as total_allocated,
            json_agg(
              json_build_object(
                'eventId', ra.event_id,
                'title', ra.event_title,
                'quantity', ra.quantity_allocated
              )
            ) as events
          FROM resource_allocations ra
          WHERE ra.resource_type = 'consumable'
          GROUP BY ra.resource_id, ra.resource_name, ra.available_quantity
          HAVING SUM(ra.quantity_allocated) > ra.available_quantity
        ) sub
      )
      SELECT * FROM exclusive_conflicts
      UNION ALL
      SELECT * FROM consumable_conflicts
      ORDER BY violation_type, resource_name
    `;

    const result = await this.eventRepository.query(query);
    return result.map(row => ({
      resourceId: row.resource_id,
      resourceName: row.resource_name,
      violationType: row.violation_type,
      violatingEvents: row.violating_events
    }));
  }

  async getResourceUtilization(organizationId?: string): Promise<ResourceUtilization[]> {
    const query = `
      WITH hourly_usage AS (
        SELECT 
          COALESCE(r.organization_id, e.organization_id) as organization_id,
          r.id as resource_id,
          r.name as resource_name,
          r.type as resource_type,
          r.scope,
          e.id as event_id,
          e.start_time,
          e.end_time,
          er.quantity_allocated,
          EXTRACT(EPOCH FROM (e.end_time - e.start_time)) / 3600 as hours_used
        FROM resources r
        JOIN event_resources er ON r.id = er.resource_id
        JOIN events e ON er.event_id = e.id
        WHERE e.deleted_at IS NULL
          AND e.status NOT IN ('cancelled', 'draft')
          AND r.is_active = true
          ${organizationId ? `AND COALESCE(r.organization_id, e.organization_id) = $1` : ''}
      ),
      peak_concurrent AS (
        SELECT 
          organization_id,
          resource_id,
          MAX(concurrent_count) as peak_concurrent_usage
        FROM (
          SELECT 
            hu1.organization_id,
            hu1.resource_id,
            hu1.start_time as time_point,
            COUNT(*) as concurrent_count
          FROM hourly_usage hu1
          JOIN hourly_usage hu2 ON 
            hu1.organization_id = hu2.organization_id
            AND hu1.resource_id = hu2.resource_id
            AND tstzrange(hu2.start_time, hu2.end_time) @> hu1.start_time
          GROUP BY hu1.organization_id, hu1.resource_id, hu1.start_time
        ) sub
        GROUP BY organization_id, resource_id
      ),
      utilization_stats AS (
        SELECT 
          hu.organization_id,
          hu.resource_id,
          hu.resource_name,
          hu.resource_type,
          hu.scope,
          COUNT(DISTINCT hu.event_id) as total_events,
          ROUND(SUM(hu.hours_used)::numeric, 2) as total_hours,
          ROUND(AVG(hu.hours_used)::numeric, 2) as avg_hours_per_event,
          ROUND(PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY hu.hours_used)::numeric, 2) as median_hours_per_event,
          MIN(hu.start_time) as first_usage,
          MAX(hu.end_time) as last_usage,
          ROUND(
            (EXTRACT(EPOCH FROM (MAX(hu.end_time) - MIN(hu.start_time))) / 3600)::numeric,
            2
          ) as total_time_span_hours
        FROM hourly_usage hu
        GROUP BY hu.organization_id, hu.resource_id, hu.resource_name, hu.resource_type, hu.scope
      )
      SELECT 
        o.name as organization_name,
        us.resource_name,
        us.resource_type,
        us.scope,
        us.total_events,
        us.total_hours,
        us.avg_hours_per_event,
        us.median_hours_per_event,
        COALESCE(pc.peak_concurrent_usage, 1) as peak_concurrent_usage,
        us.total_time_span_hours,
        ROUND(
          (us.total_hours / NULLIF(us.total_time_span_hours, 0) * 100)::numeric,
          2
        ) as utilization_percentage,
        CASE 
          WHEN us.total_hours < 10 THEN 'UNDERUTILIZED'
          WHEN us.total_hours BETWEEN 10 AND 50 THEN 'MODERATE'
          WHEN us.total_hours > 50 THEN 'HIGH_USAGE'
        END as utilization_category,
        us.first_usage,
        us.last_usage
      FROM utilization_stats us
      JOIN organizations o ON us.organization_id = o.id
      LEFT JOIN peak_concurrent pc ON 
        us.organization_id = pc.organization_id 
        AND us.resource_id = pc.resource_id
      ORDER BY o.name, us.total_hours DESC
    `;

    const params = organizationId ? [organizationId] : [];
    return await this.eventRepository.query(query, params);
  }

  async findParentEventViolations(): Promise<ParentEventViolation[]> {
    const query = `
      WITH RECURSIVE event_hierarchy AS (
        SELECT 
          e.id,
          e.title,
          e.organization_id,
          e.start_time,
          e.end_time,
          e.parent_event_id,
          0 as level,
          ARRAY[e.id] as path
        FROM events e
        WHERE e.parent_event_id IS NULL
          AND e.deleted_at IS NULL
        
        UNION ALL
        
        SELECT 
          e.id,
          e.title,
          e.organization_id,
          e.start_time,
          e.end_time,
          e.parent_event_id,
          eh.level + 1,
          eh.path || e.id
        FROM events e
        JOIN event_hierarchy eh ON e.parent_event_id = eh.id
        WHERE e.deleted_at IS NULL
          AND NOT e.id = ANY(eh.path)
      ),
      parent_child_pairs AS (
        SELECT 
          parent.id as parent_id,
          parent.title as parent_title,
          parent.start_time as parent_start,
          parent.end_time as parent_end,
          child.id as child_id,
          child.title as child_title,
          child.start_time as child_start,
          child.end_time as child_end,
          child.level
        FROM event_hierarchy parent
        JOIN event_hierarchy child ON child.parent_event_id = parent.id
      ),
      violations AS (
        SELECT 
          parent_id,
          parent_title,
          parent_start,
          parent_end,
          child_id,
          child_title,
          child_start,
          child_end,
          level,
          CASE 
            WHEN child_start < parent_start THEN 'CHILD_STARTS_BEFORE_PARENT'
            WHEN child_end > parent_end THEN 'CHILD_ENDS_AFTER_PARENT'
            WHEN child_start >= parent_end THEN 'CHILD_STARTS_AFTER_PARENT_ENDS'
            WHEN child_end <= parent_start THEN 'CHILD_ENDS_BEFORE_PARENT_STARTS'
          END as violation_type,
          CASE 
            WHEN child_start < parent_start THEN 
              EXTRACT(EPOCH FROM (parent_start - child_start)) / 3600
            WHEN child_end > parent_end THEN 
              EXTRACT(EPOCH FROM (child_end - parent_end)) / 3600
            ELSE 0
          END as violation_hours
        FROM parent_child_pairs
        WHERE child_start < parent_start 
          OR child_end > parent_end
          OR child_start >= parent_end
          OR child_end <= parent_start
      )
      SELECT 
        parent_id,
        parent_title,
        parent_start,
        parent_end,
        COUNT(*) as violation_count,
        json_agg(
          json_build_object(
            'childId', child_id,
            'childTitle', child_title,
            'childStart', child_start,
            'childEnd', child_end,
            'violationType', violation_type,
            'violationHours', ROUND(violation_hours::numeric, 2),
            'nestingLevel', level
          )
          ORDER BY child_start
        ) as violations
      FROM violations
      GROUP BY parent_id, parent_title, parent_start, parent_end
      ORDER BY violation_count DESC, parent_start
    `;

    return await this.eventRepository.query(query);
  }

  async getExternalAttendeeReport(threshold: number = 50): Promise<ExternalAttendeeReport[]> {
    const query = `
      WITH event_attendee_stats AS (
        SELECT 
          e.id as event_id,
          e.organization_id,
          e.title,
          e.start_time,
          e.end_time,
          e.capacity,
          e.allow_external_attendees,
          e.external_attendee_limit,
          COUNT(*) FILTER (WHERE a.user_id IS NOT NULL) as internal_count,
          COUNT(*) FILTER (WHERE a.external_email IS NOT NULL) as external_count,
          COUNT(*) as total_count,
          ROUND(
            (COUNT(*) FILTER (WHERE a.external_email IS NOT NULL)::float / 
             NULLIF(COUNT(*), 0) * 100)::numeric,
            2
          ) as external_percentage
        FROM events e
        LEFT JOIN attendees a ON e.id = a.event_id 
          AND a.registration_status != 'cancelled'
        WHERE e.deleted_at IS NULL
          AND e.allow_external_attendees = true
        GROUP BY e.id
      ),
      threshold_violations AS (
        SELECT 
          *,
          CASE 
            WHEN external_attendee_limit IS NOT NULL 
              AND external_count > external_attendee_limit 
            THEN 'LIMIT_EXCEEDED'
            WHEN external_count > capacity * 0.5 
            THEN 'EXCEEDS_50_PERCENT'
            WHEN external_count > internal_count 
            THEN 'MORE_EXTERNAL_THAN_INTERNAL'
          END as violation_type,
          CASE 
            WHEN external_attendee_limit IS NOT NULL 
            THEN external_count - external_attendee_limit
            ELSE 0
          END as overage
        FROM event_attendee_stats
      ),
      org_stats AS (
        SELECT 
          organization_id,
          COUNT(*) as events_with_violations,
          SUM(external_count) as total_external_attendees,
          AVG(external_percentage) as avg_external_percentage
        FROM threshold_violations
        WHERE violation_type IS NOT NULL
        GROUP BY organization_id
      )
      SELECT 
        o.name as organization_name,
        tv.event_id,
        tv.title as event_title,
        tv.start_time,
        tv.end_time,
        tv.capacity,
        tv.internal_count,
        tv.external_count,
        tv.total_count,
        tv.external_percentage,
        tv.external_attendee_limit,
        tv.violation_type,
        tv.overage,
        RANK() OVER (
          PARTITION BY tv.organization_id 
          ORDER BY tv.external_count DESC
        ) as rank_in_org,
        os.events_with_violations as org_total_violations,
        ROUND(os.avg_external_percentage::numeric, 2) as org_avg_external_pct
      FROM threshold_violations tv
      JOIN organizations o ON tv.organization_id = o.id
      JOIN org_stats os ON tv.organization_id = os.organization_id
      WHERE tv.violation_type IS NOT NULL
        AND tv.external_percentage >= $1
      ORDER BY o.name, tv.external_count DESC
    `;

    return await this.eventRepository.query(query, [threshold]);
  }
}