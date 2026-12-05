import { createClient } from 'jsr:@supabase/supabase-js@2'

const productionOrigin = 'https://kalendarz-43r.pages.dev'
const allowedOrigins = new Set([
  productionOrigin,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
])

function isAllowedOrigin(origin: string | null) {
  if (!origin) return true
  if (allowedOrigins.has(origin)) return true

  try {
    return new URL(origin).hostname.endsWith('.kalendarz-43r.pages.dev')
  } catch {
    return false
  }
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin')
  if (!isAllowedOrigin(origin)) {
    return Response.json({ error: 'Origin not allowed.' }, { status: 403 })
  }

  const corsHeaders = {
    'Access-Control-Allow-Origin': origin ?? productionOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }

  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: corsHeaders })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error('Email confirmation function is missing Supabase environment variables.')
    return Response.json({ error: 'Email confirmation service is not configured.' }, { status: 500, headers: corsHeaders })
  }

  const authorization = request.headers.get('Authorization')
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!accessToken) {
    return Response.json({ error: 'Authentication required.' }, { status: 401, headers: corsHeaders })
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: { user }, error: authError } = await authClient.auth.getUser(accessToken)
  if (authError || !user) {
    return Response.json({ error: 'Authentication required.' }, { status: 401, headers: corsHeaders })
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()
  if (profileError) {
    console.error('Could not verify admin role:', profileError.message)
    return Response.json({ error: 'Unable to verify administrator access.' }, { status: 500, headers: corsHeaders })
  }
  if (profile?.role !== 'admin' && profile?.role !== 'owner') {
    return Response.json({ error: 'Administrator access required.' }, { status: 403, headers: corsHeaders })
  }

  const { data: override, error: overrideError } = await adminClient
    .from('user_permission_overrides')
    .select('access_level')
    .eq('user_id', user.id)
    .eq('module_key', 'user_management')
    .maybeSingle()
  const { data: defaultPermission, error: permissionError } = await adminClient
    .from('role_permissions')
    .select('access_level')
    .eq('role', profile.role)
    .eq('module_key', 'user_management')
    .maybeSingle()
  if (overrideError || permissionError) {
    console.error('Could not verify user-management permission:', overrideError?.message ?? permissionError?.message)
    return Response.json({ error: 'Unable to verify user-management permission.' }, { status: 500, headers: corsHeaders })
  }
  if (profile.role !== 'owner' && (override?.access_level ?? defaultPermission?.access_level) !== 'write') {
    return Response.json({ error: 'User-management permission required.' }, { status: 403, headers: corsHeaders })
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return Response.json({ error: 'Invalid request body.' }, { status: 400, headers: corsHeaders })
  }
  if (!payload || typeof payload !== 'object') {
    return Response.json({ error: 'Invalid request body.' }, { status: 400, headers: corsHeaders })
  }

  const requestBody = payload as Record<string, unknown>
  const targetUserId = requestBody.targetUserId
  const requestedAction = requestBody.action
  const action = requestedAction === undefined ? 'confirm' : requestedAction
  if (typeof targetUserId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetUserId)) {
    return Response.json({ error: 'A valid target user ID is required.' }, { status: 400, headers: corsHeaders })
  }
  if (action !== 'confirm' && action !== 'resend') {
    return Response.json({ error: 'A valid email verification action is required.' }, { status: 400, headers: corsHeaders })
  }

  const { data: targetProfile, error: targetProfileError } = await adminClient
    .from('profiles')
    .select('role')
    .eq('id', targetUserId)
    .maybeSingle()
  if (targetProfileError) {
    console.error('Could not verify target account role:', targetProfileError.message)
    return Response.json({ error: 'Unable to verify the selected account.' }, { status: 500, headers: corsHeaders })
  }
  if (!targetProfile) {
    return Response.json({ error: 'The selected account was not found.' }, { status: 404, headers: corsHeaders })
  }
  if (targetProfile.role === 'owner' && profile.role !== 'owner') {
    return Response.json({ error: 'Only the application owner can manage an owner email address.' }, { status: 403, headers: corsHeaders })
  }

  const { data: targetAuthUser, error: targetAuthError } = await adminClient.auth.admin.getUserById(targetUserId)
  if (targetAuthError) {
    console.error('Could not load target authentication user:', targetAuthError.message)
    return Response.json({ error: 'Unable to load the selected account.' }, { status: 500, headers: corsHeaders })
  }
  if (!targetAuthUser.user) {
    return Response.json({ error: 'The selected account was not found.' }, { status: 404, headers: corsHeaders })
  }
  if (action === 'resend') {
    const targetEmail = targetAuthUser.user.email
    if (!targetEmail) {
      return Response.json({ error: 'The selected account has no email address.' }, { status: 400, headers: corsHeaders })
    }

    const verificationRevoked = Boolean(targetAuthUser.user.email_confirmed_at)
    if (verificationRevoked) {
      const { error: revokeError } = await adminClient.auth.admin.updateUserById(targetUserId, { email_confirm: false })
      if (revokeError) {
        console.error('Could not revoke target user email confirmation:', revokeError.message)
        return Response.json({ error: 'Unable to revoke the selected email confirmation.' }, { status: 400, headers: corsHeaders })
      }
    }

    const { error: resendError } = await authClient.auth.resend({
      type: 'signup',
      email: targetEmail,
      options: { emailRedirectTo: origin ?? productionOrigin },
    })
    if (resendError) {
      console.error('Could not send a new email verification link:', resendError.message)
      const message = verificationRevoked
        ? 'The old email confirmation was revoked, but the new link could not be sent. Try sending it again.'
        : 'Unable to send a new email verification link. Try again later.'
      return Response.json({ error: message }, { status: resendError.status === 429 ? 429 : 502, headers: corsHeaders })
    }

    console.info('Administrator requested new email verification.', { adminUserId: user.id, targetUserId, verificationRevoked })
    return Response.json({ success: true, verificationRevoked }, { status: 200, headers: corsHeaders })
  }

  if (targetAuthUser.user.email_confirmed_at) {
    return Response.json({ success: true, alreadyVerified: true }, { status: 200, headers: corsHeaders })
  }

  const { error: updateError } = await adminClient.auth.admin.updateUserById(targetUserId, { email_confirm: true })
  if (updateError) {
    console.error('Could not confirm target user email:', updateError.message)
    return Response.json({ error: 'Unable to confirm the selected email address.' }, { status: 400, headers: corsHeaders })
  }

  console.info('Administrator confirmed a user email address.', { adminUserId: user.id, targetUserId })
  return Response.json({ success: true, alreadyVerified: false }, { status: 200, headers: corsHeaders })
})
