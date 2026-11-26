DROP TABLE IF EXISTS eventpermissions, events, users CASCADE;

CREATE TABLE users (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email         VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    name          VARCHAR(100) NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- MySQL's utf8mb4_unicode_ci made the email check case-insensitive; this keeps that behaviour
CREATE UNIQUE INDEX uq_users_email ON users (LOWER(email));

CREATE TABLE events (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name          VARCHAR(100) NOT NULL,
    date_and_time VARCHAR(100) NOT NULL,
    host_id       BIGINT       REFERENCES users(id),
    event_type    VARCHAR(100),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT rooms_is_array CHECK (jsonb_typeof(rooms) = 'object')
);

CREATE TABLE eventpermissions (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id       BIGINT       NOT NULL REFERENCES users(id),
    event_id      BIGINT       NOT NULL REFERENCES events(id),
    permissions   VARCHAR(32)  NOT NULL DEFAULT 'view'
);

CREATE TABLE floors (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name          VARCHAR(10)  NOT NULL,
    event_id      BIGINT       NOT NULL REFERENCES events(id)
);

CREATE TABLE rooms (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name          VARCHAR(50)  NOT NULL,
    floor_id      BIGINT       NOT NULL REFERENCES floors(id),
    shape         VARCHAR(511) NOT NULL,
    max_occupancy BIGINT       NOT NULL
);

CREATE TABLE activities (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name          VARCHAR(50)  NOT NULL,
    room_id       BIGINT       NOT NULL REFERENCES rooms(id),
    host_id       BIGINT       NOT NULL REFERENCES users(id),
    start_time    TIMESTAMPTZ  NOT NULL,
    end_time      TIMESTAMPTZ  NOT NULL
);

CREATE TABLE attendees (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id       BIGINT       NOT NULL REFERENCES rooms(id),
    time          TIMESTAMPTZ  NOT NULL
);

-- Postgres has no ON UPDATE CURRENT_TIMESTAMP, so a trigger does the same job
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_set_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER events_set_updated_at
    BEFORE UPDATE ON events
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();