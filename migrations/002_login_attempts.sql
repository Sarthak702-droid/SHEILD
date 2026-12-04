ALTER TABLE login_attempts ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE login_attempts ADD PRIMARY KEY(id);
ALTER TABLE login_attempts ADD COLUMN successful boolean NOT NULL DEFAULT false;
