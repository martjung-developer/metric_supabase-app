// app/(auth)/login/page.tsx

'use client'

import { Suspense, useRef, useState, useEffect } from 'react'
import Image                       from 'next/image'
import Link                        from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { Eye, EyeOff, ArrowRight, AlertCircle, ArrowLeft, Loader2 } from 'lucide-react'
import { MoleculeBackground }      from '@/animations/auth/MoleculeBackground'
import { signInWithId } from '@/lib/services/auth'
import Turnstile, { type TurnstileHandle } from '@/components/auth/Turnstile'
import { detectRoleFromId, normaliseId } from '@/lib/utils/auth'
import type { UserRole } from '@/lib/types/auth'
import styles from '../auth.module.css'

// ── Constants ─────────────────────────────────────────────────────────────────

const ROLE_LABELS: Record<UserRole, string> = {
  student: 'Student',
  faculty: 'Faculty',
  admin:   'Department Admin',
}

// ── Variants ──────────────────────────────────────────────────────────────────

const cardAnim = {
  initial:    { opacity: 0, y: 18, scale: 0.97 },
  animate:    { opacity: 1, y: 0,  scale: 1    },
  transition: { duration: 0.42, ease: [0.34, 1.2, 0.64, 1] as const },
}

const fieldAnim = (delay = 0) => ({
  initial:    { opacity: 0, y: 8 },
  animate:    { opacity: 1, y: 0 },
  transition: { duration: 0.28, delay },
})

// ── Helpers ───────────────────────────────────────────────────────────────────

function isValidRole(v: string | null): v is UserRole {
  return v === 'student' || v === 'faculty' || v === 'admin'
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginContent />
    </Suspense>
  )
}

function LoginContent() {
  const turnstileEnabled = process.env.NEXT_PUBLIC_TURNSTILE_ENABLED !== 'false'
  const router = useRouter()
  const searchParams = useSearchParams()
  const queryRole    = searchParams.get('role')
  const selectedRole = isValidRole(queryRole) ? queryRole : null

  useEffect(() => {
    if (queryRole !== null && !selectedRole) {
      router.replace('/role-select')
    }
  }, [queryRole, router, selectedRole])

  const [userId,       setUserId]       = useState('')
  const [password,     setPassword]     = useState('')
  const [showPw,       setShowPw]       = useState(false)
  const [loading,      setLoading]      = useState(false)
  const [error,        setError]        = useState<string | null>(null)
  const [idError,      setIdError]      = useState<string | null>(null)
  const [captchaToken, setCaptchaToken] = useState('')
  const turnstileRef = useRef<TurnstileHandle>(null)
  const detectedRole = detectRoleFromId(userId)
  const displayRole  = selectedRole ?? detectedRole

  function handleIdChange(value: string) {
    setUserId(value)
    setIdError(null)
    setError(null)
  }

  function validateIdOnBlur() {
    if (!userId.trim()) { return }
    const validFormat = /^(?:\d{2}-\d{4}-\d{3}|[a-z]+-\d{5,6})$/i.test(normaliseId(userId))
    setIdError(validFormat ? null : 'Enter a valid ID.')
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (loading) { return }

    setError(null)
    setIdError(null)

    if (!userId.trim()) { setIdError('Please enter your ID.'); return }
    const validFormat = /^(?:\d{2}-\d{4}-\d{3}|[a-z]+-\d{5,6})$/i.test(normaliseId(userId))
    if (!validFormat) { setIdError('Enter a valid ID.'); return }
    if (!password) { setError('Please enter your password.'); return }
    setLoading(true)
    const result = await signInWithId(userId.trim(), password, selectedRole ?? undefined, captchaToken)
    setLoading(false)

    if (result.success && result.redirectTo) {
      window.location.href = result.redirectTo
      return
    }

    if (!result.success) {
      turnstileRef.current?.reset()
      setError(result.error ?? 'Invalid ID or password')
      return
    }

  }

  if (queryRole !== null && !selectedRole) { return null }

  return (
    <>
      <MoleculeBackground />

      <div className={styles.authPage}>
        <motion.div className={styles.card} {...cardAnim}>

          {/* ── Back + Logo ── */}
          <div className={styles.logoWrap} style={{ position: 'relative' }}>
            <Link href="/role-select" className={styles.cardBackLink} aria-label="Back to role selection">
              <ArrowLeft size={13} strokeWidth={2} />
              Back
            </Link>
            <Image
              src="/images/metric-logo.png"
              alt="M.E.T.R.I.C."
              height={44}
              width={160}
              className={styles.logoImg}
              priority
              onError={(e) => {
                const parent = e.currentTarget.parentElement
                if (parent) {
                  parent.innerHTML = '<span class="logoTextFallback">M.E.T.R.I.C.</span>'
                }
              }}
            />
          </div>

          {/* ── Role hint pill ── */}
          {displayRole && (
            <div className={styles.roleHintRow}>
              <span className={styles.roleHintLabel}>Signing in as</span>
              <span className={styles.roleHintPill} data-role={displayRole}>
                {ROLE_LABELS[displayRole]}
              </span>
              <Link href="/role-select" className={styles.roleHintChange}>Change</Link>
            </div>
          )}

          <h1 className={styles.heading}>Welcome back</h1>
          <p className={styles.subheading}>Enter your credentials to access your account</p>

          {/* ── Error banner ── */}
          <AnimatePresence>
            {error && (
              <motion.div
                className={styles.errorBanner}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                style={{ marginBottom: '0.75rem' }}
              >
                <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                {error}
              </motion.div>
            )}
          </AnimatePresence>

          <form className={styles.form} onSubmit={handleSubmit} noValidate>

            {/* ── ID Number ── */}
            <motion.div className={styles.fieldGroup} {...fieldAnim(0)}>
              <div className={styles.fieldRow}>
                <label className={styles.label} htmlFor="login-id">ID NUMBER</label>

              </div>

              <input
                id="login-id"
                className={[
                  styles.input,
                  idError   ? styles.inputError    : '',
                ].join(' ')}
                type="text"
                placeholder="23-0249-605  or  SBIT-16113"
                value={userId}
                onChange={(e) => handleIdChange(e.target.value)}
                onBlur={validateIdOnBlur}
                autoComplete="username"
                spellCheck={false}
              />

              {idError && (
                <span className={styles.fieldError}>{idError}</span>
              )}

            </motion.div>

            {/* ── Password ── */}
            <motion.div className={styles.fieldGroup} {...fieldAnim(0.06)}>
              <div className={styles.fieldRow}>
                <label className={styles.label} htmlFor="login-password">Password</label>
                <Link href="/forgot-password" className={styles.forgotLink}>Forgot password?</Link>
              </div>
              <div className={styles.inputWrap}>
                <input
                  id="login-password"
                  className={styles.input}
                  type={showPw ? 'text' : 'password'}
                  placeholder="•••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className={styles.inputToggle}
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                >
                  {showPw
                    ? <EyeOff size={15} strokeWidth={2} />
                    : <Eye   size={15} strokeWidth={2} />}
                </button>
              </div>
            </motion.div>

            <Turnstile ref={turnstileRef} onToken={setCaptchaToken} />

            {/* ── Submit ── */}
            <motion.button
              type="submit"
              className={styles.submitBtn}
              disabled={loading || (turnstileEnabled && !captchaToken)}
              whileHover={loading || (turnstileEnabled && !captchaToken) ? {} : { y: -1 }}
              whileTap={loading  ? {} : { scale: 0.985 }}
            >
              {loading
                ? <><Loader2 size={15} className={styles.spinnerIcon} /> Signing in…</>
                : <> Log in <ArrowRight size={15} strokeWidth={2.5} /></>}
            </motion.button>

            <p className={styles.switchPrompt}>
              Don&apos;t have an account?{' '}
              <Link href="/signup" className={styles.switchLink}>Sign up</Link>
            </p>

          </form>
        </motion.div>
      </div>
    </>
  )
}

