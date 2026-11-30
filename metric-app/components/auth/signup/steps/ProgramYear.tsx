// components/auth/signup/steps/Step3ProgramYear.tsx
import { motion }            from 'framer-motion'
import { ArrowRight }        from 'lucide-react'
import type { SignupState }  from '@/lib/types/auth/'
import { PROGRAMS }          from '@/lib/types/auth/'
import { SignupBackButton }  from '../SignupBackButton'
import styles from '@/app/(auth)/auth.module.css'

interface Step3ProgramYearProps {
  programCode: SignupState['programCode']
  onChange:    (partial: Partial<Pick<SignupState, 'programCode'>>) => void
  onNext:      () => void
  onBack:      () => void
}

export function Step3ProgramYear({
  programCode, onChange, onNext, onBack,
}: Step3ProgramYearProps) {
  return (
    <div className={styles.form}>

      {/* ── Program ── */}
      <div className={styles.fieldGroup}>
        <label className={styles.label}>Program</label>
        <div className={styles.programGrid}>
          {PROGRAMS.map((p) => (
            <button
              key={p.value}
              type="button"
              className={[
                styles.programBtn,
                programCode === p.value ? styles.programBtnActive : '',
              ].join(' ')}
              onClick={() => onChange({ programCode: p.value })}
            >
              {p.value}
            </button>
          ))}
        </div>

        {programCode && (
          <p style={{
            fontSize:   '0.75rem',
            color:      '#6366f1',
            fontWeight: 500,
            textAlign:  'center',
            margin:     '0.35rem 0 0',
          }}>
            {PROGRAMS.find((program) => program.value === programCode)?.label ?? programCode}
          </p>
        )}
      </div>

      {/* ── Nav ── */}
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <SignupBackButton onClick={onBack} />
        <motion.button
          type="button"
          className={styles.submitBtn}
          style={{ flex: 1, marginTop: 0 }}
          disabled={!programCode}
          onClick={onNext}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.985 }}
        >
          Continue <ArrowRight size={15} strokeWidth={2.5} />
        </motion.button>
      </div>
    </div>
  )
}
