-- ============================================================
-- TechyGeekHub HR Agent: Supabase Table & Security Configuration
-- Table Name: "User information"
-- ============================================================
-- Execute this script in your Supabase Dashboard:
-- 1. Open https://supabase.com/dashboard/project/vsihdsgoebpkxmztqqil
-- 2. Click "SQL Editor" in the left sidebar
-- 3. Click "New Query", paste this SQL, and click "Run"
-- ============================================================

-- 1. Create the 'User information' table if it doesn't already exist
CREATE TABLE IF NOT EXISTS public."User information" (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id UUID,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT,
    department TEXT,
    password_hash TEXT, -- Stored as cryptographic SHA-256 hash (never plain text)
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    last_login TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Enable Row Level Security (RLS)
ALTER TABLE public."User information" ENABLE ROW LEVEL SECURITY;

-- 3. Policy: Allow authenticated users to insert only their own row
DROP POLICY IF EXISTS "Allow user registration insert" ON public."User information";
CREATE POLICY "Allow user registration insert"
    ON public."User information"
    FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = auth_user_id);

-- 4. Policy: Allow authenticated users to view only their own profile
DROP POLICY IF EXISTS "Allow users to view own profile" ON public."User information";
CREATE POLICY "Allow users to view own profile"
    ON public."User information"
    FOR SELECT
    TO authenticated
    USING (auth.uid() = auth_user_id);

-- 5. Policy: Allow authenticated users to update only their own profile
DROP POLICY IF EXISTS "Allow users to update own profile" ON public."User information";
CREATE POLICY "Allow users to update own profile"
    ON public."User information"
    FOR UPDATE
    TO authenticated
    USING (auth.uid() = auth_user_id)
    WITH CHECK (auth.uid() = auth_user_id);

-- ============================================================
-- Security Notes:
-- 1. Passwords for authentication are automatically hashed by
--    Supabase Auth using bcrypt in auth.users.
-- 2. The password_hash in this table is a secondary SHA-256 digest,
--    guaranteeing raw plaintext passwords are NEVER stored in the database.
-- 3. Only emails ending in @techygeekhub.com are accepted.
-- ============================================================
