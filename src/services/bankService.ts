import { supabase } from '../lib/supabase'
import type { Bank, BankFormData } from '../types/bank'

const BANK_LOGOS_BUCKET = 'bank-logos'
const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024
const ALLOWED_LOGO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

const transformBankRow = (row: any): Bank => ({
  id: row.id,
  name: row.name,
  shortName: row.short_name,
  address: row.address,
  logoUrl: row.logo_url || null,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

const transformBankForInsert = (bank: BankFormData): any => ({
  name: bank.name,
  short_name: bank.shortName,
  address: bank.address
})

const transformBankForUpdate = (bank: BankFormData): any => ({
  name: bank.name,
  short_name: bank.shortName,
  address: bank.address
})

const getLogoExtension = (file: File): string => {
  const fromName = file.name.split('.').pop()?.toLowerCase()
  if (fromName && ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(fromName)) {
    return fromName === 'jpeg' ? 'jpg' : fromName
  }

  switch (file.type) {
    case 'image/png':
      return 'png'
    case 'image/webp':
      return 'webp'
    case 'image/gif':
      return 'gif'
    default:
      return 'jpg'
  }
}

const getStoragePathFromLogoUrl = (logoUrl: string | null | undefined): string | null => {
  if (!logoUrl) return null

  const marker = `/storage/v1/object/public/${BANK_LOGOS_BUCKET}/`
  const markerIndex = logoUrl.indexOf(marker)
  if (markerIndex === -1) return null

  return decodeURIComponent(logoUrl.slice(markerIndex + marker.length).split('?')[0])
}

const validateLogoFile = (file: File) => {
  if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
    throw new Error('Logo must be a JPG, PNG, WEBP, or GIF image')
  }

  if (file.size > MAX_LOGO_SIZE_BYTES) {
    throw new Error('Logo must be 2 MB or smaller')
  }
}

export const bankService = {
  async getAllBanks(): Promise<Bank[]> {
    try {
      const { data, error } = await supabase
        .from('banks')
        .select('*')
        .order('name', { ascending: true })

      if (error) throw error
      return data ? data.map(transformBankRow) : []
    } catch (error) {
      console.error('Error fetching banks:', error)
      throw error
    }
  },

  async getBankById(id: number): Promise<Bank | null> {
    try {
      const { data, error } = await supabase
        .from('banks')
        .select('*')
        .eq('id', id)
        .single()

      if (error) throw error
      return data ? transformBankRow(data) : null
    } catch (error) {
      console.error('Error fetching bank:', error)
      throw error
    }
  },

  async createBank(bankData: BankFormData): Promise<Bank> {
    try {
      const bankDataForInsert = transformBankForInsert(bankData)
      const { data, error } = await supabase
        .from('banks')
        .insert(bankDataForInsert)
        .select()
        .single()

      if (error) throw error

      const createdBank = transformBankRow(data)
      if (bankData.logoFile) {
        try {
          return await this.updateBankLogo(createdBank.id, bankData.logoFile)
        } catch (logoError) {
          console.error('Bank created, but logo upload failed:', logoError)
          throw new Error('Bank saved, but the logo could not be uploaded')
        }
      }

      return createdBank
    } catch (error) {
      console.error('Error creating bank:', error)
      throw error
    }
  },

  async updateBank(id: number, updates: BankFormData): Promise<Bank> {
    try {
      const updateData = transformBankForUpdate(updates)
      updateData.updated_at = new Date().toISOString()

      const { data, error } = await supabase
        .from('banks')
        .update(updateData)
        .eq('id', id)
        .select()
        .single()

      if (error) throw error

      if (updates.logoFile) {
        return await this.updateBankLogo(id, updates.logoFile, data.logo_url)
      }

      if (updates.removeLogo) {
        return await this.removeBankLogo(id, data.logo_url)
      }

      return transformBankRow(data)
    } catch (error) {
      console.error('Error updating bank:', error)
      throw error
    }
  },

  async updateBankLogo(id: number, file: File, previousLogoUrl?: string | null): Promise<Bank> {
    validateLogoFile(file)

    const filePath = `${id}/${Date.now()}.${getLogoExtension(file)}`
    const { error: uploadError } = await supabase.storage
      .from(BANK_LOGOS_BUCKET)
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type
      })

    if (uploadError) throw uploadError

    const { data: publicUrlData } = supabase.storage
      .from(BANK_LOGOS_BUCKET)
      .getPublicUrl(filePath)

    const { data, error } = await supabase
      .from('banks')
      .update({
        logo_url: publicUrlData.publicUrl,
        updated_at: new Date().toISOString()
      })
      .eq('id', id)
      .select()
      .single()

    if (error) {
      await supabase.storage.from(BANK_LOGOS_BUCKET).remove([filePath])
      throw error
    }

    const previousPath = getStoragePathFromLogoUrl(previousLogoUrl)
    if (previousPath && previousPath !== filePath) {
      await supabase.storage.from(BANK_LOGOS_BUCKET).remove([previousPath])
    }

    return transformBankRow(data)
  },

  async removeBankLogo(id: number, logoUrl?: string | null): Promise<Bank> {
    const { data, error } = await supabase
      .from('banks')
      .update({
        logo_url: null,
        updated_at: new Date().toISOString()
      })
      .eq('id', id)
      .select()
      .single()

    if (error) throw error

    const storagePath = getStoragePathFromLogoUrl(logoUrl)
    if (storagePath) {
      await supabase.storage.from(BANK_LOGOS_BUCKET).remove([storagePath])
    }

    return transformBankRow(data)
  },

  async deleteBank(id: number): Promise<void> {
    try {
      const existingBank = await this.getBankById(id)
      const { error } = await supabase
        .from('banks')
        .delete()
        .eq('id', id)

      if (error) throw error

      const storagePath = getStoragePathFromLogoUrl(existingBank?.logoUrl)
      if (storagePath) {
        await supabase.storage.from(BANK_LOGOS_BUCKET).remove([storagePath])
      }
    } catch (error) {
      console.error('Error deleting bank:', error)
      throw error
    }
  },

  async searchBanks(query: string): Promise<Bank[]> {
    try {
      const { data, error } = await supabase
        .from('banks')
        .select('*')
        .or(`name.ilike.%${query}%,short_name.ilike.%${query}%`)
        .order('name', { ascending: true })

      if (error) throw error
      return data ? data.map(transformBankRow) : []
    } catch (error) {
      console.error('Error searching banks:', error)
      throw error
    }
  }
}
