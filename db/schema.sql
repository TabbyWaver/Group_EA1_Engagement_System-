DROP TABLE IF EXISTS eventpermissions, events, users, floors, rooms, activities, attendance CASCADE;

CREATE TABLE users (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email         VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    name          VARCHAR(100) NOT NULL,
    isadminesque  BIGINT       NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- MySQL's utf8mb4_unicode_ci made the email check case-insensitive; this keeps that behaviour
CREATE UNIQUE INDEX uq_users_email ON users (LOWER(email));

CREATE TABLE events (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name          VARCHAR(100) NOT NULL,
    date_and_time VARCHAR(100) NOT NULL,
    host_id       BIGINT       REFERENCES users(id),
    start_time    TIMESTAMPTZ  NOT NULL,
    end_time      TIMESTAMPTZ  NOT NULL,
    event_type    VARCHAR(100),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE eventpermissions (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id       BIGINT       NOT NULL REFERENCES users(id),
    event_id      BIGINT       NOT NULL REFERENCES events(id),
    permissions   VARCHAR(32)  NOT NULL DEFAULT 'view'
);

CREATE TABLE floors (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name          VARCHAR(50)  NOT NULL,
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
    host_id       BIGINT       REFERENCES users(id),
    start_time    TIMESTAMPTZ  NOT NULL,
    end_time      TIMESTAMPTZ  NOT NULL
);

CREATE TABLE attendance (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id       BIGINT       NOT NULL REFERENCES rooms(id),
    population    BIGINT       NOT NULL,
    time          TIMESTAMPTZ  NOT NULL
);

CREATE TABLE furniture (
    id            BIGINT       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id       BIGINT       NOT NULL REFERENCES rooms(id),
    typr          VARCHAR(100) NOT NULL,
    posx          BIGINT       NOT NULL,
    posy          BIGINT       NOT NULL
);
