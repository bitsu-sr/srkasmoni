import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Save, Trash2, X } from 'lucide-react'
import type { Bank, BankFormData } from '../types/bank'
import { useLanguage } from '../contexts/LanguageContext'
import BankLogo from './BankLogo'
import './BankModal.css'

interface BankModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (bankData: BankFormData) => Promise<void> | void
  bank?: Bank | null
  mode: 'create' | 'edit'
}

interface BankFormErrors {
  name?: string
  shortName?: string
  address?: string
  logo?: string
}

const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024
const ALLOWED_LOGO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

const BankModal = ({ isOpen, onClose, onSave, bank, mode }: BankModalProps) => {
  const { t } = useLanguage()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [formData, setFormData] = useState<BankFormData>({
    name: '',
    shortName: '',
    address: ''
  })
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null)
  const [removeLogo, setRemoveLogo] = useState(false)
  const [errors, setErrors] = useState<BankFormErrors>({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    if (bank && mode === 'edit') {
      setFormData({
        name: bank.name,
        shortName: bank.shortName,
        address: bank.address
      })
      setLogoPreviewUrl(bank.logoUrl)
    } else {
      setFormData({
        name: '',
        shortName: '',
        address: ''
      })
      setLogoPreviewUrl(null)
    }
    setLogoFile(null)
    setRemoveLogo(false)
    setErrors({})
    setSaveError('')
    setSaving(false)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }, [bank, mode, isOpen])

  useEffect(() => {
    return () => {
      if (logoPreviewUrl && logoPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(logoPreviewUrl)
      }
    }
  }, [logoPreviewUrl])

  const handleInputChange = (field: keyof Pick<BankFormData, 'name' | 'shortName' | 'address'>, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }))

    if (errors[field]) {
      setErrors(prev => ({
        ...prev,
        [field]: undefined
      }))
    }
  }

  const handleLogoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
      setErrors(prev => ({ ...prev, logo: t('settings.banks.logoTypeError') }))
      event.target.value = ''
      return
    }

    if (file.size > MAX_LOGO_SIZE_BYTES) {
      setErrors(prev => ({ ...prev, logo: t('settings.banks.logoSizeError') }))
      event.target.value = ''
      return
    }

    if (logoPreviewUrl && logoPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(logoPreviewUrl)
    }

    setLogoFile(file)
    setRemoveLogo(false)
    setLogoPreviewUrl(URL.createObjectURL(file))
    setErrors(prev => ({ ...prev, logo: undefined }))
  }

  const handleRemoveLogo = () => {
    if (logoPreviewUrl && logoPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(logoPreviewUrl)
    }
    setLogoFile(null)
    setLogoPreviewUrl(null)
    setRemoveLogo(true)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const validateForm = (): boolean => {
    const newErrors: BankFormErrors = {}

    if (!formData.name.trim()) {
      newErrors.name = t('settings.banks.nameRequired')
    }

    if (!formData.shortName.trim()) {
      newErrors.shortName = t('settings.banks.shortNameRequired')
    } else if (formData.shortName.length > 50) {
      newErrors.shortName = t('settings.banks.shortNameMax')
    }

    if (!formData.address.trim()) {
      newErrors.address = t('settings.banks.addressRequired')
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!validateForm()) return

    try {
      setSaving(true)
      setSaveError('')
      await onSave({
        ...formData,
        logoFile,
        removeLogo
      })
    } catch (err) {
      console.error('Error saving bank:', err)
      const message = err instanceof Error
        ? err.message
        : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('settings.banks.saveError')
      setSaveError(message || t('settings.banks.saveError'))
    } finally {
      setSaving(false)
    }
  }

  const handleClose = () => {
    if (saving) return
    setFormData({
      name: '',
      shortName: '',
      address: ''
    })
    setLogoFile(null)
    setLogoPreviewUrl(null)
    setRemoveLogo(false)
    setErrors({})
    setSaveError('')
    onClose()
  }

  if (!isOpen) return null

  const previewName = formData.name || bank?.name || '?'

  return (
    <div className="modal-overlay" onClick={handleClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{mode === 'create' ? t('settings.banks.addTitle') : t('settings.banks.editTitle')}</h2>
          <button className="modal-close" onClick={handleClose} disabled={saving}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          <div className="form-group bank-logo-field">
            <label>{t('settings.banks.logo')} <span className="optional-label">{t('settings.banks.optional')}</span></label>
            <div className="bank-logo-upload">
              <BankLogo name={previewName} logoUrl={logoPreviewUrl} size="lg" />
              <div className="bank-logo-upload-controls">
                <input
                  ref={fileInputRef}
                  type="file"
                  id="bank-logo"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleLogoChange}
                  hidden
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={saving}
                >
                  <ImagePlus size={16} />
                  {logoPreviewUrl ? t('settings.banks.replaceLogo') : t('settings.banks.uploadLogo')}
                </button>
                {logoPreviewUrl && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleRemoveLogo}
                    disabled={saving}
                  >
                    <Trash2 size={16} />
                    {t('settings.banks.removeLogo')}
                  </button>
                )}
                <p className="bank-logo-hint">{t('settings.banks.logoHint')}</p>
              </div>
            </div>
            {errors.logo && <span className="error-message">{errors.logo}</span>}
          </div>

          <div className="form-group">
            <label htmlFor="name">{t('settings.banks.name')} *</label>
            <input
              type="text"
              id="name"
              value={formData.name}
              onChange={(e) => handleInputChange('name', e.target.value)}
              placeholder={t('settings.banks.namePlaceholder')}
              className={errors.name ? 'error' : ''}
            />
            {errors.name && <span className="error-message">{errors.name}</span>}
          </div>

          <div className="form-group">
            <label htmlFor="shortName">{t('settings.banks.shortName')} *</label>
            <input
              type="text"
              id="shortName"
              value={formData.shortName}
              onChange={(e) => handleInputChange('shortName', e.target.value)}
              placeholder={t('settings.banks.shortNamePlaceholder')}
              className={errors.shortName ? 'error' : ''}
            />
            {errors.shortName && <span className="error-message">{errors.shortName}</span>}
          </div>

          <div className="form-group">
            <label htmlFor="address">{t('settings.banks.address')} *</label>
            <textarea
              id="address"
              value={formData.address}
              onChange={(e) => handleInputChange('address', e.target.value)}
              placeholder={t('settings.banks.addressPlaceholder')}
              rows={3}
              className={errors.address ? 'error' : ''}
            />
            {errors.address && <span className="error-message">{errors.address}</span>}
          </div>

          {saveError && <p className="error-message">{saveError}</p>}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={handleClose} disabled={saving}>
              {t('settings.cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={16} />
              {saving
                ? t('settings.banks.saving')
                : mode === 'create'
                  ? t('settings.banks.addBank')
                  : t('settings.saveChanges')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default BankModal
