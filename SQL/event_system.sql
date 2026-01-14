CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- =====================================================
-- CORE ENTITIES
-- =====================================================

CREATE TABLE organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    timezone VARCHAR(50) DEFAULT 'UTC',
    max_events INTEGER DEFAULT 100,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,
    
    CONSTRAINT valid_slug CHECK (slug ~ '^[a-z0-9-]+$')
);

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    role VARCHAR(50) DEFAULT 'member',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    CONSTRAINT unique_email_per_org UNIQUE (organization_id, email),
    CONSTRAINT valid_email CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
    CONSTRAINT valid_role CHECK (role IN ('admin', 'manager', 'member'))
);

-- =====================================================
-- RESOURCE MANAGEMENT
-- =====================================================

CREATE TYPE resource_type AS ENUM ('exclusive', 'shareable', 'consumable');
CREATE TYPE resource_scope AS ENUM ('organization', 'global');

CREATE TABLE resources (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    type resource_type NOT NULL,
    scope resource_scope NOT NULL DEFAULT 'organization',
    
    -- Type-specific fields
    max_concurrent_usage INTEGER, -- for shareable resources
    available_quantity INTEGER,   -- for consumable resources
    
    metadata JSONB DEFAULT '{}',
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Global resources don't belong to an organization
    CONSTRAINT global_resources_no_org CHECK (
        (scope = 'global' AND organization_id IS NULL) OR
        (scope = 'organization' AND organization_id IS NOT NULL)
    ),
    
    -- Type-specific validations
    CONSTRAINT shareable_has_max_usage CHECK (
        type != 'shareable' OR max_concurrent_usage > 0
    ),
    CONSTRAINT consumable_has_quantity CHECK (
        type != 'consumable' OR available_quantity >= 0
    ),
    
    CONSTRAINT unique_resource_name UNIQUE (organization_id, name)
);

-- =====================================================
-- EVENT MANAGEMENT
-- =====================================================

CREATE TABLE events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    parent_event_id UUID REFERENCES events(id) ON DELETE CASCADE,
    
    title VARCHAR(255) NOT NULL,
    description TEXT,
    
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    capacity INTEGER NOT NULL DEFAULT 50,
    
    allow_external_attendees BOOLEAN DEFAULT false,
    external_attendee_limit INTEGER,
    
    status VARCHAR(50) DEFAULT 'draft',
    metadata JSONB DEFAULT '{}',
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,
    
    -- Time constraints
    CONSTRAINT valid_time_range CHECK (end_time > start_time),
    CONSTRAINT valid_capacity CHECK (capacity > 0),
    CONSTRAINT valid_status CHECK (status IN ('draft', 'published', 'cancelled', 'completed')),
    
    -- Prevent circular parent relationships
    CONSTRAINT no_self_parent CHECK (id != parent_event_id),
    
    -- External attendee limit validation
    CONSTRAINT external_limit_valid CHECK (
        NOT allow_external_attendees OR external_attendee_limit IS NULL OR external_attendee_limit > 0
    ),
    
    -- Create exclusion constraint for time-based conflicts (advanced feature)
    EXCLUDE USING gist (
        organization_id WITH =,
        tstzrange(start_time, end_time) WITH &&
    ) WHERE (deleted_at IS NULL AND parent_event_id IS NULL)
);

-- Index for parent-child queries
CREATE INDEX idx_events_parent ON events(parent_event_id) WHERE parent_event_id IS NOT NULL;
CREATE INDEX idx_events_time_range ON events USING gist (tstzrange(start_time, end_time));
CREATE INDEX idx_events_organization ON events(organization_id) WHERE deleted_at IS NULL;

-- =====================================================
-- RESOURCE ALLOCATION
-- =====================================================

CREATE TABLE event_resources (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
    
    quantity_allocated INTEGER DEFAULT 1,
    notes TEXT,
    
    allocated_at TIMESTAMPTZ DEFAULT NOW(),
    allocated_by UUID REFERENCES users(id),
    
    CONSTRAINT unique_event_resource UNIQUE (event_id, resource_id),
    CONSTRAINT positive_quantity CHECK (quantity_allocated > 0)
);

CREATE INDEX idx_event_resources_event ON event_resources(event_id);
CREATE INDEX idx_event_resources_resource ON event_resources(resource_id);

-- =====================================================
-- ATTENDEE MANAGEMENT
-- =====================================================

CREATE TABLE attendees (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    
    -- Internal user OR external email
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    external_email VARCHAR(255),
    external_name VARCHAR(255),
    
    registration_status VARCHAR(50) DEFAULT 'registered',
    checked_in_at TIMESTAMPTZ,
    
    metadata JSONB DEFAULT '{}',
    registered_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Must be either internal user OR external attendee
    CONSTRAINT attendee_identity CHECK (
        (user_id IS NOT NULL AND external_email IS NULL) OR
        (user_id IS NULL AND external_email IS NOT NULL)
    ),
    
    -- External email validation
    CONSTRAINT valid_external_email CHECK (
        external_email IS NULL OR 
        external_email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'
    ),
    
    CONSTRAINT valid_registration_status CHECK (
        registration_status IN ('registered', 'waitlisted', 'cancelled', 'attended')
    ),
    
    -- Prevent duplicate registrations
    CONSTRAINT unique_user_event UNIQUE NULLS NOT DISTINCT (event_id, user_id, external_email)
);

CREATE INDEX idx_attendees_event ON attendees(event_id);
CREATE INDEX idx_attendees_user ON attendees(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_attendees_checkin ON attendees(event_id, checked_in_at) WHERE checked_in_at IS NOT NULL;

-- =====================================================
-- AUDIT & TRACKING
-- =====================================================

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID NOT NULL,
    action VARCHAR(50) NOT NULL,
    user_id UUID REFERENCES users(id),
    changes JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at DESC);

-- =====================================================
-- MATERIALIZED VIEWS FOR PERFORMANCE
-- =====================================================

-- Resource utilization summary
CREATE MATERIALIZED VIEW resource_utilization_summary AS
WITH resource_usage AS (
    SELECT 
        r.id as resource_id,
        r.organization_id,
        r.name as resource_name,
        r.type as resource_type,
        e.id as event_id,
        e.start_time,
        e.end_time,
        EXTRACT(EPOCH FROM (e.end_time - e.start_time)) / 3600 as hours_used,
        er.quantity_allocated
    FROM resources r
    JOIN event_resources er ON r.id = er.resource_id
    JOIN events e ON er.event_id = e.id
    WHERE e.deleted_at IS NULL
        AND e.status != 'cancelled'
        AND r.is_active = true
)
SELECT 
    organization_id,
    resource_id,
    resource_name,
    resource_type,
    COUNT(DISTINCT event_id) as total_events,
    SUM(hours_used) as total_hours_used,
    ROUND(AVG(hours_used)::numeric, 2) as avg_hours_per_event,
    MAX(quantity_allocated) as peak_quantity_used,
    MIN(start_time) as first_usage,
    MAX(end_time) as last_usage
FROM resource_usage
GROUP BY organization_id, resource_id, resource_name, resource_type;

CREATE UNIQUE INDEX idx_resource_util_summary ON resource_utilization_summary(resource_id);

-- Event attendance summary
CREATE MATERIALIZED VIEW event_attendance_summary AS
SELECT 
    e.id as event_id,
    e.organization_id,
    e.title,
    e.start_time,
    e.end_time,
    e.capacity,
    COUNT(a.id) as total_registered,
    COUNT(a.id) FILTER (WHERE a.user_id IS NOT NULL) as internal_attendees,
    COUNT(a.id) FILTER (WHERE a.external_email IS NOT NULL) as external_attendees,
    COUNT(a.id) FILTER (WHERE a.checked_in_at IS NOT NULL) as checked_in_count,
    ROUND(
        (COUNT(a.id) FILTER (WHERE a.checked_in_at IS NOT NULL)::float / 
         NULLIF(COUNT(a.id), 0) * 100)::numeric, 
        2
    ) as attendance_rate_percent
FROM events e
LEFT JOIN attendees a ON e.id = a.event_id
WHERE e.deleted_at IS NULL
GROUP BY e.id, e.organization_id, e.title, e.start_time, e.end_time, e.capacity;

CREATE UNIQUE INDEX idx_event_attendance_summary ON event_attendance_summary(event_id);

-- =====================================================
-- HELPER FUNCTIONS
-- =====================================================

-- Function to check parent-child time boundaries
CREATE OR REPLACE FUNCTION validate_parent_child_times()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.parent_event_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM events
            WHERE id = NEW.parent_event_id
                AND start_time <= NEW.start_time
                AND end_time >= NEW.end_time
        ) THEN
            RAISE EXCEPTION 'Child event must be within parent event time boundaries';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER check_parent_child_times
    BEFORE INSERT OR UPDATE ON events
    FOR EACH ROW
    WHEN (NEW.parent_event_id IS NOT NULL)
    EXECUTE FUNCTION validate_parent_child_times();

-- Function to update timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_organizations_updated_at BEFORE UPDATE ON organizations
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_events_updated_at BEFORE UPDATE ON events
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_resources_updated_at BEFORE UPDATE ON resources
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- =====================================================
-- SEED DATA FOR TESTING
-- =====================================================

-- Insert sample organizations
INSERT INTO organizations (name, slug) VALUES
    ('Tech Conference Inc', 'tech-conference'),
    ('Community Events Co', 'community-events'),
    ('Global Workshops', 'global-workshops');

-- Insert global resources
INSERT INTO resources (name, description, type, scope, max_concurrent_usage) VALUES
    ('Premium Projector', 'High-end 4K projector', 'shareable', 'global', 3),
    ('Sound System Pro', 'Professional audio equipment', 'shareable', 'global', 2);

-- Additional indexes for query optimization
CREATE INDEX idx_events_organization_time ON events(organization_id, start_time, end_time) 
    WHERE deleted_at IS NULL;
CREATE INDEX idx_users_organization_active ON users(organization_id) 
    WHERE is_active = true;
CREATE INDEX idx_resources_type_scope ON resources(type, scope) 
    WHERE is_active = true;