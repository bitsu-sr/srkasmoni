export interface Bank {
  id: number
  name: string
  shortName: string
  address: string
  logoUrl: string | null
  createdAt: string
  updatedAt: string
}

export interface BankFormData {
  name: string
  shortName: string
  address: string
  logoFile?: File | null
  removeLogo?: boolean
}
