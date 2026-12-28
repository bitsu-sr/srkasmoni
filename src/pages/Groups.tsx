import { useState, useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Users, Calendar, DollarSign, Edit, Trash2, Eye, Download, Upload, CheckCircle, Grid, List, Settings2 } from 'lucide-react'
import type { Group, GroupFormData } from '../types/member'
import { groupService } from '../services/groupService'
import { groupsOptimizedService, GroupWithDetails } from '../services/groupsOptimizedService'
import { pdfService } from '../services/pdfService'
import { useAuth } from '../contexts/AuthContext'
import GroupModal from '../components/GroupModal'
import DeleteConfirmModal from '../components/DeleteConfirmModal'
import MonthFilter from '../components/MonthFilter'
import { useMonthFilter } from '../hooks/useMonthFilter'
import { useColumnVisibility, type ColumnDef } from '../hooks/useColumnVisibility'
import { formatDateRange, calculateDuration, formatMonthYear } from '../utils/dateUtils'
import { formatGroupAmount, isGroupCurrency, normalizeGroupCurrency } from '../utils/currency'
import './Groups.css'
import { useLanguage } from '../contexts/LanguageContext'
import { usePerformanceSettings } from '../contexts/PerformanceSettingsContext'

interface CSVImportResult {
  success: number
  errors: string[]
  total: number
}

const Groups = () => {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { settings, updateSetting } = usePerformanceSettings()
  const { t } = useLanguage()
  const { selectedMonth, updateMonth } = useMonthFilter('groups')
  const isAdmin = user?.role === 'admin'
  const [groups, setGroups] = useState<GroupWithDetails[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [csvImportResult, setCsvImportResult] = useState<CSVImportResult | null>(null)
  const [isImporting, setIsImporting] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [exportingSection, setExportingSection] = useState<'active' | 'upcoming' | 'closed' | null>(null)
  const [pdfExportError, setPdfExportError] = useState('')
  
  // Modal states
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [selectedGroup, setSelectedGroup] = useState<GroupWithDetails | null>(null)
  
  // Sorting state
  const [sortField, setSortField] = useState<'name' | 'monthlyAmount' | 'members'>('name')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')

  // View mode state - use stored preference from performance settings
  const [viewMode, setViewMode] = useState<'card' | 'table'>(settings.groupsViewMode)
  const [isColumnMenuOpen, setIsColumnMenuOpen] = useState(false)
  const columnMenuRef = useRef<HTMLDivElement>(null)

  const groupColumnDefs = useMemo<ColumnDef[]>(() => {
    const columns: ColumnDef[] = [
      { key: 'name', label: t('groups.columns.name'), defaultVisible: true },
      { key: 'status', label: t('groups.columns.status'), defaultVisible: false },
      { key: 'members', label: t('groups.columns.members'), defaultVisible: true },
      { key: 'monthlyAmount', label: t('groups.columns.monthlyAmount'), defaultVisible: true },
      { key: 'duration', label: t('groups.columns.duration'), defaultVisible: true },
      { key: 'toReceive', label: t('groups.columns.toReceive'), defaultVisible: true },
      { key: 'first', label: t('groups.columns.first'), defaultVisible: false },
      { key: 'last', label: t('groups.columns.last'), defaultVisible: false },
      { key: 'deadline', label: t('groups.columns.deadline'), defaultVisible: false },
      { key: 'progress', label: t('groups.columns.progress'), defaultVisible: true }
    ]

    if (isAdmin) {
      columns.push({ key: 'actions', label: t('groups.columns.actions'), defaultVisible: true })
    }

    return columns
  }, [isAdmin, t])

  const {
    visibility,
    toggleColumn,
    visibleColumns,
    allColumns
  } = useColumnVisibility('groups', groupColumnDefs, 'database')

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (columnMenuRef.current && !columnMenuRef.current.contains(event.target as Node)) {
        setIsColumnMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    loadGroups()
  }, [selectedMonth])

  // Sync viewMode with performance settings
  useEffect(() => {
    setViewMode(settings.groupsViewMode)
  }, [settings.groupsViewMode])

  const loadGroups = async () => {
    try {
      setLoading(true)
      
      // Use the optimized service to get all groups with details
      const groupsData = await groupsOptimizedService.getAllGroupsWithDetails()
      
      // Show all groups - no filtering
      setGroups(groupsData)
    } catch (err) {
      setError('Failed to load groups')
      console.error('Error loading groups:', err)
    } finally {
      setLoading(false)
    }
  }

  // Separate groups into active, upcoming, and closed based on selected month
  const { activeGroups, upcomingGroups, closedGroups } = useMemo(() => {
    const currentMonth = selectedMonth || new Date().toISOString().split('T')[0].substring(0, 7)
    const nextActive: GroupWithDetails[] = []
    const nextUpcoming: GroupWithDetails[] = []
    const nextClosed: GroupWithDetails[] = []

    groups.forEach(group => {
      if (group.startDate) {
        const startMonth = group.startDate.substring(0, 7)
        if (currentMonth < startMonth) {
          nextUpcoming.push(group)
          return
        }
      }

      if (group.endDate) {
        const endMonth = group.endDate.substring(0, 7)
        if (currentMonth > endMonth) {
          nextClosed.push(group)
          return
        }
      }

      nextActive.push(group)
    })

    return {
      activeGroups: nextActive,
      upcomingGroups: nextUpcoming,
      closedGroups: nextClosed
    }
  }, [groups, selectedMonth])

  const groupStats = useMemo(() => {
    const activeSlots = activeGroups.reduce(
      (sum, group) => sum + (group.slotsInfo?.total || group.members?.length || 0),
      0
    )

    const totalsByCurrency = new Map<string, number>()
    activeGroups.forEach(group => {
      const duration =
        group.duration ||
        (group.startDate && group.endDate ? calculateDuration(group.startDate, group.endDate) : 0)
      const amount = (group.monthlyAmount || 0) * duration
      const currency = normalizeGroupCurrency(group.currency)
      totalsByCurrency.set(currency, (totalsByCurrency.get(currency) || 0) + amount)
    })

    const totalToReceiveLabel =
      totalsByCurrency.size === 0
        ? formatGroupAmount(0, 'SRD')
        : Array.from(totalsByCurrency.entries())
            .map(([currency, amount]) => formatGroupAmount(amount, currency))
            .join(' · ')

    return {
      activeCount: activeGroups.length,
      upcomingCount: upcomingGroups.length,
      activeSlots,
      totalToReceiveLabel
    }
  }, [activeGroups, upcomingGroups])

  // Sort groups based on current sort field and direction
  const getSortedGroups = (groupsToSort: GroupWithDetails[]) => {
    return [...groupsToSort].sort((a, b) => {
      let aValue: any
      let bValue: any
      
      switch (sortField) {
        case 'name':
          aValue = a.name.toLowerCase()
          bValue = b.name.toLowerCase()
          break
        case 'monthlyAmount':
          aValue = a.monthlyAmount || 0
          bValue = b.monthlyAmount || 0
          break
        case 'members':
          aValue = a.members?.length || 0
          bValue = b.members?.length || 0
          break
        default:
          aValue = a.name.toLowerCase()
          bValue = b.name.toLowerCase()
      }
      
      if (sortDirection === 'asc') {
        return aValue < bValue ? -1 : aValue > bValue ? 1 : 0
      } else {
        return aValue > bValue ? -1 : aValue < bValue ? 1 : 0
      }
    })
  }

  // Handle sort field change
  const handleSortFieldChange = (field: 'name' | 'monthlyAmount' | 'members') => {
    if (sortField === field) {
      // Toggle direction if same field
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc')
    } else {
      // Set new field with ascending direction
      setSortField(field)
      setSortDirection('asc')
    }
  }

  // Get sort icon for a field
  const getSortIcon = (field: 'name' | 'monthlyAmount' | 'members') => {
    if (sortField !== field) return null
    return sortDirection === 'asc' ? '↑' : '↓'
  }

  // Helper function to convert Group to GroupWithDetails
  const convertGroupToGroupWithDetails = (group: Group): GroupWithDetails => ({
    ...group,
    description: group.description || '',
    created_at: group.createdAt || new Date().toISOString(),
    updated_at: group.updatedAt || new Date().toISOString(),
    members: [],
    slotsInfo: { paid: 0, total: 0 }
  })

  // Helper function to convert GroupWithDetails back to Group for modals
  const convertGroupWithDetailsToGroup = (groupWithDetails: GroupWithDetails): Group => ({
    id: groupWithDetails.id,
    name: groupWithDetails.name,
    description: groupWithDetails.description,
    currency: normalizeGroupCurrency(groupWithDetails.currency),
    monthlyAmount: groupWithDetails.monthlyAmount,
    startDate: groupWithDetails.startDate,
    endDate: groupWithDetails.endDate,
    maxMembers: groupWithDetails.maxMembers,
    maxMembersPerSlot: groupWithDetails.maxMembersPerSlot,
    status: groupWithDetails.status,
    duration: groupWithDetails.duration,
    paymentDeadlineDay: groupWithDetails.paymentDeadlineDay,
    lateFinePercentage: groupWithDetails.lateFinePercentage,
    lateFineFixedAmount: groupWithDetails.lateFineFixedAmount,
    createdAt: groupWithDetails.created_at,
    updatedAt: groupWithDetails.updated_at
  })

  const handleCreateGroup = async (groupData: any) => {
    if (!isAdmin) {
      setError('Only administrators can create groups')
      return
    }
    
    try {
      const newGroup = await groupService.createGroup(groupData)
      const newGroupWithDetails = convertGroupToGroupWithDetails(newGroup)
      setGroups(prev => [...prev, newGroupWithDetails])
      setShowCreateModal(false)
      
      // Refresh groups from database to ensure data consistency
      await loadGroups()
    } catch (err) {
      setError('Failed to create group')
      console.error('Error creating group:', err)
    }
  }

  const handleEditGroup = async (groupData: any) => {
    if (!isAdmin) {
      setError('Only administrators can edit groups')
      return
    }
    
    try {
      if (!selectedGroup) return
      
      const updatedGroup = await groupService.updateGroup(selectedGroup.id, groupData)
      const updatedGroupWithDetails = convertGroupToGroupWithDetails(updatedGroup)
      setGroups(prev => prev.map(g => g.id === updatedGroupWithDetails.id ? updatedGroupWithDetails : g))
      setShowEditModal(false)
      setSelectedGroup(null)
    } catch (err) {
      setError('Failed to update group')
      console.error('Error updating group:', err)
    }
  }

  const handleDeleteGroup = async () => {
    if (!isAdmin) {
      setError('Only administrators can delete groups')
      return
    }
    
    try {
      if (!selectedGroup) return
      
      await groupService.deleteGroup(selectedGroup.id)
      setGroups(prev => prev.filter(g => g.id !== selectedGroup.id))
      setShowDeleteModal(false)
      setSelectedGroup(null)
    } catch (err) {
      setError('Failed to delete group')
      console.error('Error deleting group:', err)
    }
  }

  const openEditModal = (group: GroupWithDetails) => {
    if (!isAdmin) {
      setError('Only administrators can edit groups')
      return
    }
    setSelectedGroup(group)
    setShowEditModal(true)
  }

  const openDeleteModal = (group: GroupWithDetails) => {
    if (!isAdmin) {
      setError('Only administrators can delete groups')
      return
    }
    setSelectedGroup(group)
    setShowDeleteModal(true)
  }

  const navigateToGroupDetails = (groupId: number) => {
    if (!isAdmin) {
      setError('Only administrators can view group details')
      return
    }
    navigate(`/groups/${groupId}`)
  }

  // CSV Import Functions
  const downloadSampleCSV = () => {
    if (!isAdmin) {
      setError('Only administrators can download sample CSV files')
      return
    }
    
    const sampleData = [
      {
        name: 'Family Savings Group',
        description: 'Monthly family savings for emergency fund',
        currency: 'SRD',
        monthlyAmount: '500',
        maxMembers: '12',
        status: 'available',
        duration: '12',
        startDate: '2024-01-01',
        endDate: '2024-12-31',
        paymentDeadlineDay: '29',
        lateFinePercentage: '5.00',
        lateFineFixedAmount: '100'
      },
      {
        name: 'Business Investment Group',
        description: 'Investment group for small business owners',
        currency: 'USD',
        monthlyAmount: '1000',
        maxMembers: '8',
        status: 'available',
        duration: '24',
        startDate: '2024-01-01',
        endDate: '2025-12-31',
        paymentDeadlineDay: '29',
        lateFinePercentage: '10.00',
        lateFineFixedAmount: '100'
      }
    ]

    const csvContent = [
      // Header row
      'name,description,currency,monthlyAmount,maxMembers,status,duration,startDate,endDate,paymentDeadlineDay,lateFinePercentage,lateFineFixedAmount',
      // Data rows
      ...sampleData.map(row => 
        Object.values(row).map(value => `"${value}"`).join(',')
      )
    ].join('\n')

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.setAttribute('href', url)
    link.setAttribute('download', 'groups_sample.csv')
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const parseCSV = (csvText: string): GroupFormData[] => {
    const lines = csvText.split('\n').filter(line => line.trim())
    if (lines.length < 2) throw new Error('CSV file must have at least a header row and one data row')

    const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''))
    const data: GroupFormData[] = []

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i]
      const values = line.split(',').map(v => v.trim().replace(/"/g, ''))
      
      if (values.length !== headers.length) {
        throw new Error(`Row ${i + 1} has ${values.length} values but expected ${headers.length}`)
      }

      const row: any = {}
      headers.forEach((header, index) => {
        row[header] = values[index]
      })

      // Validate required fields
      const requiredFields = ['name', 'monthlyAmount', 'maxMembers', 'duration', 'startDate', 'endDate', 'paymentDeadlineDay']
      for (const field of requiredFields) {
        if (!row[field] || row[field].trim() === '') {
          throw new Error(`Row ${i + 1}: Missing required field '${field}'`)
        }
      }

      // Transform to GroupFormData format
      const currencyValue = (row.currency || '').trim().toUpperCase()
      if (currencyValue && !isGroupCurrency(currencyValue === 'EURO' ? 'EUR' : currencyValue)) {
        throw new Error(`Row ${i + 1}: Invalid currency '${row.currency}'. Use SRD, USD, or EUR`)
      }

      const groupData: GroupFormData = {
        name: row.name,
        description: row.description || '',
        currency: normalizeGroupCurrency(row.currency),
        monthlyAmount: parseFloat(row.monthlyAmount),
        maxMembers: parseInt(row.maxMembers),
        status: row.status === 'closed' ? 'closed' : 'available',
        duration: parseInt(row.duration),
        startDate: row.startDate,
        endDate: row.endDate,
        paymentDeadlineDay: parseInt(row.paymentDeadlineDay) || 29,
        lateFinePercentage: parseFloat(row.lateFinePercentage) || 5.00,
        lateFineFixedAmount: parseFloat(row.lateFineFixedAmount) || 100
      }

      // Validate numeric fields
      if (isNaN(groupData.monthlyAmount) || groupData.monthlyAmount <= 0) {
        throw new Error(`Row ${i + 1}: Invalid monthly amount '${row.monthlyAmount}'`)
      }
      if (isNaN(groupData.maxMembers) || groupData.maxMembers <= 0) {
        throw new Error(`Row ${i + 1}: Invalid max members '${row.maxMembers}'`)
      }
      if (isNaN(groupData.duration) || groupData.duration <= 0) {
        throw new Error(`Row ${i + 1}: Invalid duration '${row.duration}'`)
      }
      if (isNaN(groupData.paymentDeadlineDay) || groupData.paymentDeadlineDay < 1 || groupData.paymentDeadlineDay > 31) {
        throw new Error(`Row ${i + 1}: Invalid payment deadline day '${row.paymentDeadlineDay}'. Must be between 1 and 31`)
      }
      if (isNaN(groupData.lateFinePercentage) || groupData.lateFinePercentage < 0 || groupData.lateFinePercentage > 100) {
        throw new Error(`Row ${i + 1}: Invalid late fine percentage '${row.lateFinePercentage}'. Must be between 0 and 100`)
      }
      if (isNaN(groupData.lateFineFixedAmount) || groupData.lateFineFixedAmount < 0) {
        throw new Error(`Row ${i + 1}: Invalid late fine amount '${row.lateFineFixedAmount}'. Must be non-negative`)
      }

      // Validate dates
      if (!/^\d{4}-\d{2}-\d{2}$/.test(groupData.startDate)) {
        throw new Error(`Row ${i + 1}: Invalid start date format '${row.startDate}'. Use YYYY-MM-DD format`)
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(groupData.endDate)) {
        throw new Error(`Row ${i + 1}: Invalid end date format '${row.endDate}'. Use YYYY-MM-DD format`)
      }

      data.push(groupData)
    }

    return data
  }

  const handleCSVImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!isAdmin) {
      setError('Only administrators can import CSV files')
      return
    }
    
    const file = event.target.files?.[0]
    if (!file) return

    try {
      setIsImporting(true)
      setCsvImportResult(null)

      const text = await file.text()
      const groupsToImport = parseCSV(text)
      
      const results: CSVImportResult = {
        success: 0,
        errors: [],
        total: groupsToImport.length
      }

      for (const groupData of groupsToImport) {
        try {
          const newGroup = await groupService.createGroup(groupData)
          const newGroupWithDetails = convertGroupToGroupWithDetails(newGroup)
          results.success++
          
          // Add to local state
          setGroups(prev => [...prev, newGroupWithDetails])
        } catch (error: any) {
          const errorMsg = `Failed to import group '${groupData.name}': ${error.message || 'Unknown error'}`
          results.errors.push(errorMsg)
        }
      }

      setCsvImportResult(results)
      
      // Clear the file input
      event.target.value = ''
    } catch (error: any) {
      setCsvImportResult({
        success: 0,
        errors: [error.message || 'Failed to parse CSV file'],
        total: 0
      })
    } finally {
      setIsImporting(false)
    }
  }

  const exportGroupsToCSV = () => {
    if (!isAdmin) {
      setError('Only administrators can export groups')
      return
    }
    
    if (groups.length === 0) {
      setError('No groups to export')
      return
    }

    try {
      setIsExporting(true)
      
      const csvContent = [
        // Header row
        'name,description,currency,monthlyAmount,maxMembers,status,duration,startDate,endDate,paymentDeadlineDay,lateFinePercentage,lateFineFixedAmount',
        // Data rows
        ...groups.map(group => 
          [
            `"${group.name}"`,
            `"${group.description || ''}"`,
            normalizeGroupCurrency(group.currency),
            group.monthlyAmount.toString(),
            group.maxMembers.toString(),
            group.status,
            group.duration.toString(),
            group.startDate,
            group.endDate,
            group.paymentDeadlineDay.toString(),
            group.lateFinePercentage.toString(),
            group.lateFineFixedAmount.toString()
          ].join(',')
        )
      ].join('\n')

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
      const link = document.createElement('a')
      const url = URL.createObjectURL(blob)
      link.setAttribute('href', url)
      link.setAttribute('download', `groups_export_${new Date().toISOString().split('T')[0]}.csv`)
      link.style.visibility = 'hidden'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    } catch (error) {
      setError('Failed to export groups')
      console.error('Error exporting groups:', error)
    } finally {
      setIsExporting(false)
    }
  }

  const formatSectionCount = (count: number) =>
    (count === 1 ? t('groups.sectionCountOne') : t('groups.sectionCountMany'))
      .replace('{count}', String(count))

  const handleExportSectionPdf = async (
    sectionKey: 'active' | 'upcoming' | 'closed',
    sectionTitle: string,
    sectionGroups: GroupWithDetails[]
  ) => {
    try {
      setExportingSection(sectionKey)
      setPdfExportError('')
      await pdfService.generateGroupsListPDF(sectionTitle, sectionGroups)
    } catch (err) {
      console.error('Error exporting groups PDF:', err)
      setPdfExportError(t('groups.exportPdfError'))
    } finally {
      setExportingSection(null)
    }
  }

  const getDisplayedDuration = (group: GroupWithDetails) =>
    group.startDate && group.endDate
      ? calculateDuration(group.startDate, group.endDate)
      : group.duration || 0

  const renderGroupTableCell = (group: GroupWithDetails, columnKey: string) => {
    const memberCount = group.members?.length || 0
    const slotsInfo = group.slotsInfo || { paid: 0, total: 0 }
    const duration = getDisplayedDuration(group)
    const progressPercentage = slotsInfo.total > 0
      ? Math.round((slotsInfo.paid || 0) / slotsInfo.total * 100)
      : 0

    switch (columnKey) {
      case 'name':
        return (
          <td key={columnKey} className="group-name-cell">
            <div className="group-name-info">
              <h4 className="group-name">{group.name}</h4>
            </div>
          </td>
        )
      case 'status':
        return (
          <td key={columnKey}>
            <span className={`group-status-badge group-status-${group.status}`}>
              {group.status === 'available' ? 'Available' : 'Closed'}
            </span>
          </td>
        )
      case 'members':
        return (
          <td key={columnKey} className="group-members-cell">
            <div className="members-info">
              <Users size={16} />
              <span>{memberCount} / {group.maxMembers}</span>
            </div>
          </td>
        )
      case 'monthlyAmount':
        return (
          <td key={columnKey} className="group-amount-cell">
            <div className="amount-info">
              <DollarSign size={16} />
              <span>{formatGroupAmount(group.monthlyAmount, group.currency)}</span>
            </div>
          </td>
        )
      case 'duration':
        return (
          <td key={columnKey} className="group-duration-cell">
            <div className="duration-info">
              <Calendar size={16} />
              <span>{duration > 0 ? `${duration} month${duration !== 1 ? 's' : ''}` : 'N/A'}</span>
            </div>
          </td>
        )
      case 'toReceive':
        return (
          <td key={columnKey} className="group-receive-cell">
            <span>{formatGroupAmount(group.monthlyAmount * duration, group.currency)}</span>
          </td>
        )
      case 'first':
        return <td key={columnKey}>{formatMonthYear(group.startDate)}</td>
      case 'last':
        return <td key={columnKey}>{formatMonthYear(group.endDate)}</td>
      case 'deadline':
        return (
          <td key={columnKey} className="group-deadline-cell">
            <div className="deadline-info">
              <Calendar size={16} />
              <span>{group.paymentDeadlineDay}th</span>
            </div>
          </td>
        )
      case 'progress':
        return (
          <td key={columnKey} className="group-progress-cell">
            <div className="progress-info">
              <div className="progress-bar-table">
                <div className="progress-fill-table" style={{ width: `${progressPercentage}%` }}></div>
              </div>
              <span className="progress-text">{progressPercentage}%</span>
            </div>
          </td>
        )
      case 'actions':
        return (
          <td key={columnKey} className="groups-table-actions-cell">
            <div className="groups-table-actions">
              <button
                className="groups-action-btn groups-edit-btn"
                onClick={(event) => {
                  event.stopPropagation()
                  openEditModal(group)
                }}
                title="Edit Group"
              >
                <Edit size={16} />
              </button>
              <button
                className="groups-action-btn groups-delete-btn"
                onClick={(event) => {
                  event.stopPropagation()
                  openDeleteModal(group)
                }}
                title="Delete Group"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </td>
        )
      default:
        return null
    }
  }

  const renderGroupsSection = (
    title: string,
    sectionGroups: GroupWithDetails[],
    sectionKey: 'active' | 'upcoming' | 'closed',
    isInactive = false
  ) => {
    if (sectionGroups.length === 0) return null

    const cardClass = isInactive ? 'group-card group-card-inactive' : 'group-card'
    const sectionClass = isInactive ? 'groups-section groups-section-inactive' : 'groups-section'
    const tableContainerClass = isInactive
      ? 'groups-table-container groups-table-container-inactive'
      : 'groups-table-container'
    const tableClass = isInactive ? 'groups-table groups-table-inactive' : 'groups-table'
    const rowClass = isInactive ? 'group-row-inactive' : undefined

    return (
      <div className={sectionClass} id={`groups-section-${sectionKey}`}>
        <div className="groups-section-header">
          <h2 className="groups-section-title">{title}</h2>
          <div className="groups-section-header-actions">
            <span className="groups-section-count">{formatSectionCount(sectionGroups.length)}</span>
            {isAdmin && (
              <button
                type="button"
                className="groups-btn groups-btn-secondary groups-section-export-btn"
                onClick={() => handleExportSectionPdf(sectionKey, title, sectionGroups)}
                disabled={exportingSection === sectionKey}
                title={t('groups.exportPdf')}
              >
                <Download size={16} />
                {exportingSection === sectionKey ? t('groups.exportingPdf') : t('groups.exportPdf')}
              </button>
            )}
          </div>
        </div>
        {viewMode === 'card' ? (
          <div className="groups-grid">
            {sectionGroups.map((group) => {
              const memberCount = group.members?.length || 0
              const slotsInfo = group.slotsInfo || { paid: 0, total: 0 }
              return (
                <div key={group.id} className={cardClass}>
                  <div className="group-header">
                    <div className="group-info">
                      <h3 className="group-name">{group.name}</h3>
                      <span className={`group-status-badge group-status-${group.status}`}>
                        {group.status === 'available' ? 'Available' : 'Closed'}
                      </span>
                      {group.description && (
                        <p className="group-description">{group.description}</p>
                      )}
                    </div>
                    <div className="group-actions">
                      {isAdmin && (
                        <>
                          <button 
                            className="groups-card-action-btn groups-card-view-btn"
                            onClick={() => navigateToGroupDetails(group.id)}
                            title="View Details"
                          >
                            <Eye size={16} />
                          </button>
                          <button 
                            className="groups-card-action-btn groups-card-edit-btn"
                            onClick={() => openEditModal(group)}
                            title="Edit Group"
                          >
                            <Edit size={16} />
                          </button>
                          <button 
                            className="groups-card-action-btn groups-card-delete-btn"
                            onClick={() => openDeleteModal(group)}
                            title="Delete Group"
                          >
                            <Trash2 size={16} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="group-stats">
                    <div className="stat-row">
                      <div className="stat-item">
                        <Users size={16} />
                        <span>{memberCount} / {group.maxMembers} members</span>
                      </div>
                      <div className="stat-item">
                        <Calendar size={16} />
                        <span>
                          {group.startDate && group.endDate ? 
                            `${calculateDuration(group.startDate, group.endDate)} month${calculateDuration(group.startDate, group.endDate) !== 1 ? 's' : ''}`
                            : 'N/A'
                          }
                        </span>
                      </div>
                    </div>
                    <div className="stat-row">
                      <div className="stat-item">
                        <DollarSign size={16} />
                        <span>{formatGroupAmount(group.monthlyAmount, group.currency)}/month</span>
                      </div>
                      <div className="stat-item">
                        <CheckCircle size={16} />
                        <span>
                          Slots Paid: {slotsInfo.paid || 0} / {slotsInfo.total || 0}
                        </span>
                      </div>
                    </div>
                    <div className="stat-row">
                      <div className="stat-item">
                        <Calendar size={16} />
                        <span>Due: {group.paymentDeadlineDay}th</span>
                      </div>
                      <div className="stat-item">
                        <span className="fine-info">
                          {group.lateFineFixedAmount > 0 
                            ? `Fine: ${formatGroupAmount(group.lateFineFixedAmount, group.currency)}`
                            : `Fine: ${group.lateFinePercentage}%`
                          }
                        </span>
                      </div>
                    </div>
                    
                    <div className="payment-progress">
                      <div className="progress-header">
                        <span className="progress-label">Payment Progress</span>
                        <span className="progress-percentage">
                          {slotsInfo.total > 0 
                            ? Math.round((slotsInfo.paid || 0) / slotsInfo.total * 100)
                            : 0
                          }%
                        </span>
                      </div>
                      <div className="progress-bar">
                        <div 
                          className="progress-fill"
                          style={{
                            width: `${slotsInfo.total > 0 
                              ? (slotsInfo.paid || 0) / slotsInfo.total * 100
                              : 0
                            }%`
                          }}
                        ></div>
                      </div>
                    </div>
                  </div>

                  <div className="group-period">
                    <div className="period-info">
                      <span>Period:</span>
                      <span>
                        {formatDateRange(group.startDate, group.endDate)}
                      </span>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="group-actions-main">
                      <button 
                        className="btn btn-secondary"
                        onClick={() => navigateToGroupDetails(group.id)}
                      >
                        View Details
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <div className={tableContainerClass}>
            <table className={tableClass}>
              <thead>
                <tr>
                  {visibleColumns.map(column => (
                    <th key={column.key}>{column.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sectionGroups.map((group) => (
                  <tr
                    key={group.id}
                    className={rowClass}
                    onClick={() => navigateToGroupDetails(group.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        navigateToGroupDetails(group.id)
                      }
                    }}
                    tabIndex={0}
                  >
                    {visibleColumns.map(column => renderGroupTableCell(group, column.key))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    )
  }


  if (loading) {
    return (
      <div className="groups">
        <div className="container">
          <div className="loading">{t('groups.loading')}</div>
        </div>
      </div>
    )
  }

  return (
    <div className="groups">
      <div className="groups-page-header">
        <div className="groups-container">
          <h1 className="groups-page-title">{t('groups.title')}</h1>
          <p className="groups-page-subtitle">
            {isAdmin ? t('groups.manageSubtitle') : t('groups.viewSubtitle')}
          </p>
        </div>
      </div>

      <div className="groups-container">
        {/* Month Filter */}
        <div className="groups-month-filter-container">
          <MonthFilter selectedMonth={selectedMonth} onMonthChange={updateMonth} />
        </div>

        <div className="groups-stats" aria-label="Group totals">
          {[
            {
              key: 'active',
              label: t('groups.stats.active'),
              value: groupStats.activeCount.toLocaleString(),
              icon: <Users size={18} />,
              scrollTo: 'groups-section-active'
            },
            {
              key: 'upcoming',
              label: t('groups.stats.upcoming'),
              value: groupStats.upcomingCount.toLocaleString(),
              icon: <Calendar size={18} />,
              scrollTo: 'groups-section-upcoming'
            },
            {
              key: 'slots',
              label: t('groups.stats.slots'),
              value: groupStats.activeSlots.toLocaleString(),
              icon: <Grid size={18} />,
              scrollTo: 'groups-section-active'
            },
            {
              key: 'to-receive',
              label: t('groups.stats.totalToReceive'),
              value: groupStats.totalToReceiveLabel,
              icon: <DollarSign size={18} />,
              scrollTo: 'groups-section-active'
            }
          ].map((stat) => (
            <button
              key={stat.key}
              type="button"
              className={`groups-stat-card groups-stat-card-${stat.key}`}
              onClick={() => {
                document.getElementById(stat.scrollTo)?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'start'
                })
              }}
            >
              <div className="groups-stat-icon">{stat.icon}</div>
              <span className="groups-stat-label">{stat.label}</span>
              <strong className="groups-stat-value">{stat.value}</strong>
            </button>
          ))}
        </div>

        {/* Header Actions - Only show for admins */}
        {isAdmin && (
          <div className="groups-page-actions">
            <div className="groups-csv-import-section">
              <button className="groups-btn groups-btn-secondary" onClick={downloadSampleCSV}>
                <Download size={20} />
                {t('groups.downloadSample')}
              </button>
              <button 
                className="groups-btn groups-btn-secondary" 
                onClick={exportGroupsToCSV}
                disabled={isExporting || groups.length === 0}
              >
                <Download size={20} />
                {isExporting ? 'Exporting...' : t('groups.exportGroups')}
              </button>
              <div className="groups-file-upload-wrapper">
                <input
                  type="file"
                  id="csv-upload"
                  accept=".csv"
                  onChange={handleCSVImport}
                  disabled={isImporting}
                  style={{ display: 'none' }}
                />
                <label htmlFor="csv-upload" className="groups-btn groups-btn-secondary">
                  <Upload size={20} />
                  {isImporting ? 'Importing...' : t('groups.importCsv')}
                </label>
              </div> 
            </div>
            <div className="groups-create-group-section">
              <button className="groups-btn groups-btn-primary" onClick={() => setShowCreateModal(true)}>
                <Plus size={20} />
                {t('groups.createNew')}
              </button>
            </div>
          </div>
        )}

        {/* Error Display */}
        {error && (
          <div className="groups-error-banner">
            {error}
            <button className="groups-error-close" onClick={() => setError('')}>×</button>
          </div>
        )}

        {pdfExportError && (
          <div className="groups-error-banner">
            {pdfExportError}
            <button className="groups-error-close" onClick={() => setPdfExportError('')}>×</button>
          </div>
        )}

        {/* CSV Import Results - Only show for admins */}
        {isAdmin && csvImportResult && (
          <div className={`csv-import-result ${csvImportResult.success > 0 ? 'success' : 'error'}`}>
            <div className="result-header">
              <h3>CSV Import Results</h3>
              <button 
                className="close-result" 
                onClick={() => setCsvImportResult(null)}
              >
                ×
              </button>
            </div>
            <div className="result-summary">
              <p>
                <strong>Total:</strong> {csvImportResult.total} | 
                <strong>Success:</strong> {csvImportResult.success} | 
                <strong>Errors:</strong> {csvImportResult.errors.length}
              </p>
            </div>
            {csvImportResult.errors.length > 0 && (
              <div className="result-errors">
                <h4>Import Errors:</h4>
                <ul>
                  {csvImportResult.errors.map((error, index) => (
                    <li key={index}>{error}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="groups-sorting-controls">
          {isAdmin && (
            <div className="groups-sorting-controls-left">
              <div className="groups-sort-label">Sort by:</div>
              <button 
                className={`groups-sort-btn ${sortField === 'name' ? 'active' : ''}`}
                onClick={() => handleSortFieldChange('name')}
              >
                Group Name {getSortIcon('name')}
              </button>
              <button 
                className={`groups-sort-btn ${sortField === 'monthlyAmount' ? 'active' : ''}`}
                onClick={() => handleSortFieldChange('monthlyAmount')}
              >
                Monthly Amount {getSortIcon('monthlyAmount')}
              </button>
              <button 
                className={`groups-sort-btn ${sortField === 'members' ? 'active' : ''}`}
                onClick={() => handleSortFieldChange('members')}
              >
                Members {getSortIcon('members')}
              </button>
            </div>
          )}

          <div className="groups-column-toggle-wrapper" ref={columnMenuRef}>
              <button
                type="button"
                className="groups-column-toggle-btn"
                onClick={() => setIsColumnMenuOpen(prev => !prev)}
                aria-expanded={isColumnMenuOpen}
                aria-haspopup="true"
              >
                <Settings2 size={18} />
                <span>{t('groups.columns.button')}</span>
              </button>
              {isColumnMenuOpen && (
                <div className="groups-column-menu" role="menu">
                  <div className="groups-column-menu-header">{t('groups.columns.menu')}</div>
                  {allColumns.map(column => (
                    <label key={column.key} className="groups-column-menu-item">
                      <input
                        type="checkbox"
                        checked={visibility[column.key] ?? column.defaultVisible}
                        onChange={() => toggleColumn(column.key)}
                      />
                      <span>{column.label}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {isAdmin && (
            <div className="view-mode-toggle">
              <div className="groups-toggle-label">View Mode:</div>
              <div className="groups-toggle-switch">
                <button 
                  className={`groups-toggle-btn ${viewMode === 'card' ? 'active' : ''}`}
                  onClick={() => {
                    setViewMode('card')
                    updateSetting('groupsViewMode', 'card')
                  }}
                  title="Card View"
                >
                  <Grid size={18} />
                  <span>Cards</span>
                </button>
                <button 
                  className={`groups-toggle-btn ${viewMode === 'table' ? 'active' : ''}`}
                  onClick={() => {
                    setViewMode('table')
                    updateSetting('groupsViewMode', 'table')
                  }}
                  title="Table View"
                >
                  <List size={18} />
                  <span>Table</span>
                </button>
              </div>
            </div>
            )}
        </div>

        

        {/* Groups Display */}
        {(() => {
          const sortedActiveGroups = getSortedGroups(activeGroups)
          const sortedUpcomingGroups = getSortedGroups(upcomingGroups)
          const sortedClosedGroups = getSortedGroups(closedGroups)
          
          return (
            <>
              {renderGroupsSection(t('groups.activeSection'), sortedActiveGroups, 'active')}
              {renderGroupsSection(t('groups.upcomingSection'), sortedUpcomingGroups, 'upcoming', true)}
              {renderGroupsSection(t('groups.closedSection'), sortedClosedGroups, 'closed', true)}

              {/* Empty State - Only show when there are no groups at all */}
              {groups.length === 0 && (
                <div className="empty-state">
                  <Users size={64} className="empty-icon" />
                  <h3>{t('groups.noGroupsTitle')}</h3>
                  <p>
                    {isAdmin ? t('groups.noGroupsAdmin') : t('groups.noGroupsUser')}
                  </p>
                  {isAdmin && (
                    <button className="groups-btn groups-btn-primary" onClick={() => setShowCreateModal(true)}>
                      Create Group
                    </button>
                  )}
                </div>
              )}
            </>
          )
        })()}
      </div>

      {/* Modals */}
      <GroupModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSave={handleCreateGroup}
        mode="create"
      />

      {/* Edit Group Modal */}
      {showEditModal && selectedGroup && (
        <GroupModal
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
          onSave={handleEditGroup}
          group={convertGroupWithDetailsToGroup(selectedGroup)}
          mode="edit"
        />
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && selectedGroup && (
        <DeleteConfirmModal
          isOpen={showDeleteModal}
          onClose={() => setShowDeleteModal(false)}
          onConfirm={handleDeleteGroup}
          itemName={selectedGroup?.name || ''}
          itemType="group"
        />
      )}
    </div>
  )
}

export default Groups
