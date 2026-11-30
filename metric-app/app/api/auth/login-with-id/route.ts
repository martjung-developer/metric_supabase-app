import { NextResponse, type NextRequest } from 'next/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/types/database'
import { createClient as createSessionClient } from '@/lib/supabase/server'
import { detectRoleFromId, normaliseId } from '@/lib/utils/auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const WINDOW_MS = 15 * 60 * 1000
const IP_LIMIT = 20
const ID_LIMIT = 5
const requests = new Map<string, { count: number; expiresAt: number }>()
const LOGIN_DIAGNOSTIC = 'login-diagnostic-v1'
type LoginRole = 'student' | 'faculty' | 'admin'
const LOGIN_ROLES = new Set<LoginRole>(['student', 'faculty', 'admin'])
const genericFailure = () => NextResponse.json(
  { success: false, error: 'Invalid ID or password' },
  { status: 401 },
)
const diagnosticFailure = (reason: string, status = 503) => NextResponse.json(
  { success: false, error: `Login service problem (${reason}). Check the app server logs and campus Supabase settings.`, diagnostic: LOGIN_DIAGNOSTIC },
  { status },
)

function consumeRateLimit(key: string, limit: number, now: number): boolean {
  const bucket = requests.get(key)
  if (bucket && bucket.expiresAt > now && bucket.count >= limit) {
    return true
  }
  if (!bucket || bucket.expiresAt <= now) {
    requests.set(key, { count: 1, expiresAt: now + WINDOW_MS })
  } else {
    bucket.count += 1
  }

  if (requests.size > 5000) {
    for (const [key, bucket] of requests) {
      if (bucket.expiresAt <= now) {
        requests.delete(key)
      }
    }
  }
  return false
}

function getServiceClient() {
  const url = process.env.SUPABASE_INTERNAL_URL ?? process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY
  if (!url || !key) {
    throw new Error('Service client unavailable')
  }
  return createServiceClient<Database>(url, key, { auth: { persistSession: false } })
}

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json()
    if (typeof body !== 'object' || body === null) {
      return genericFailure()
    }
    const input = body as Record<string, unknown>
    if (typeof input.id !== 'string' || typeof input.password !== 'string' ||
        (input.role !== undefined && (typeof input.role !== 'string' || !LOGIN_ROLES.has(input.role as LoginRole))) ||
        (input.captchaToken !== undefined && typeof input.captchaToken !== 'string')) {
      return genericFailure()
    }

    const id = normaliseId(input.id)
    const password = input.password
    const role = typeof input.role === 'string'
      ? input.role as LoginRole
      : detectRoleFromId(id) as LoginRole | null
    const captchaToken = typeof input.captchaToken === 'string' ? input.captchaToken : ''
    const ip = request.headers.get('x-real-ip')?.trim()
      || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
      || 'unknown'
    if (!id || !password) {
      return genericFailure()
    }
    if (process.env.NEXT_PUBLIC_TURNSTILE_ENABLED !== 'false' && input.captchaToken !== undefined && !captchaToken) {
      return genericFailure()
    }
    if (consumeRateLimit(`ip:${ip}`, IP_LIMIT, Date.now())) {
      return diagnosticFailure('rate limit reached; restart the app server to clear local test limits', 429)
    }
    if (consumeRateLimit(`id:${id}`, ID_LIMIT, Date.now())) {
      console.error('[TEMP-DIAG] rate_limited')
      return diagnosticFailure('rate limit reached; restart the app server to clear local test limits', 429)
    }

    let service: ReturnType<typeof getServiceClient>
    try {
      service = getServiceClient()
    } catch {
      console.error('[login-with-id] Supabase URL or service role key is missing')
      return diagnosticFailure('server configuration is missing')
    }
    let userId: string | null = null
    let lookupError: { code: string; message: string } | null = null

    if (role === 'student') {
      const result = await service.from('students').select('id, user_id').eq('student_id', id).maybeSingle()
        .overrideTypes<{ id: string; user_id: string | null }, { merge: false }>()
      lookupError = result.error
      userId = result.data?.user_id ?? result.data?.id ?? null
    } else if (role === 'faculty') {
      const result = await service.from('faculty').select('user_id, is_active').eq('faculty_id', id).maybeSingle()
        .overrideTypes<{ user_id: string | null; is_active: boolean }, { merge: false }>()
      lookupError = result.error
      userId = result.data?.is_active ? result.data.user_id : null
    } else if (role === 'admin') {
      const result = await service.from('admins').select('user_id').eq('admin_id', id).maybeSingle()
        .overrideTypes<{ user_id: string | null }, { merge: false }>()
      lookupError = result.error
      userId = result.data?.user_id ?? null
    }

    if (lookupError) {
      console.error('[login-with-id] ID lookup failed', { code: lookupError.code, message: lookupError.message })
      return diagnosticFailure('account lookup failed; check schema, grants, and service key')
    }

    const profileLookupId = userId ?? '00000000-0000-0000-0000-000000000000'
    const { data: emailProfile } = await service
      .from('profiles')
      .select('email')
      .eq('id', profileLookupId)
      .maybeSingle()
    let email = emailProfile?.email ?? null

    if (!email && userId) {
      const { data: authUser, error: authUserError } = await service.auth.admin.getUserById(userId)
      if (authUserError) {
        console.error('[login-with-id] auth user lookup failed', { message: authUserError.message })
        return diagnosticFailure('Auth user lookup failed')
      }
      email = authUser.user?.email ?? null
    }

    // Use the same password-auth request for unknown IDs so the response path
    // does not disclose whether the selected role's ID record exists.
    const supabase = await createSessionClient()
    const authEmail = email ?? `unknown-${encodeURIComponent(id)}@invalid.invalid`
    const { data: authData, error } = await supabase.auth.signInWithPassword({
      email: authEmail,
      password,
      ...(captchaToken ? { options: { captchaToken } } : {}),
    })
    if (error) {
      if (/captcha/i.test(error.message)) {
        console.error('[login-with-id] Supabase rejected CAPTCHA token', { message: error.message })
        return diagnosticFailure('Supabase CAPTCHA verification failed; test Turnstile keys may not be accepted by Supabase')
      } else {
        const safeMessage = error.message.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
        console.error(`[TEMP-DIAG] signin_error:${safeMessage}`)
      }
    }

    const authenticatedUserId = authData.user?.id ?? userId ?? '00000000-0000-0000-0000-000000000000'
    const { data: profile, error: profileError } = await service
      .from('profiles')
      .select('role')
      .eq('id', authenticatedUserId)
      .maybeSingle()

    if (profileError) {
      console.error('[login-with-id] Profile role lookup failed', { code: profileError.code, message: profileError.message })
      if (error) {
        await supabase.auth.signOut()
        return genericFailure()
      }
      await supabase.auth.signOut()
      return diagnosticFailure('profile lookup failed')
    }

    const roleMatches = profile?.role === role
    if (error || !email || !authData.user || !roleMatches) {
      // Clear a session if password auth succeeded but this portal was wrong.
      await supabase.auth.signOut()
      return genericFailure()
    }

    return NextResponse.json({ success: true, diagnostic: LOGIN_DIAGNOSTIC })
  } catch {
    console.error('[login-with-id] unexpected login service error')
    return diagnosticFailure('unexpected server error')
  }
}
