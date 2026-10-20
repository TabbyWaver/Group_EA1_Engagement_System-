CREATE TABLE users (
    id            bigint generated always as identity primary key,
    email         VARCHAR(255)    NOT NULL,
    password_hash VARCHAR(255)    NOT NULL,
    name          VARCHAR(100)    NOT NULL,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now(),
    constraint uq_users_email unique (email)
);
alter table users enable row level security;