import { Link } from 'react-router-dom'
import { Edit, Trash2, Eye, FileText } from 'lucide-react'
import type { Payment } from '../types/payment'
import { paymentSlotService } from '../services/paymentSlotService'
import { formatPaymentDate } from '../utils/dateUtils'
import PaymentStatusEditor from './PaymentStatusEditor'
import './PaymentTable.css'

export type PaymentSortField =
  | 'paymentDate'
  | 'firstName'
  | 'lastName'
  | 'group'
  | 'slot'
  | 'amount'
  | 'senderBank'
  | 'receiverBank'
  | 'status'

export type SortDirection = 'asc' | 'desc'

interface PaymentTableProps {
  payments: Payment[]
  onEdit?: (payment: Payment) => void
  onDelete?: (payment: Payment) => void
  onView: (payment: Payment) => void
  onStatusUpdate?: (updatedPayment: Payment) => void
  onGenerateReceipt?: (payment: Payment) => void
  canManagePayments?: boolean
  sortField?: PaymentSortField | null
  sortDirection?: SortDirection
  onSort?: (field: PaymentSortField) => void
}

const PaymentTable = ({
  payments,
  onEdit,
  onDelete,
  onView,
  onStatusUpdate,
  onGenerateReceipt,
  canManagePayments = false,
  sortField = null,
  sortDirection = 'asc',
  onSort
}: PaymentTableProps) => {
  const formatAmount = (amount: number) => {
    return `SRD ${amount.toLocaleString()}`
  }

  const formatSlot = (slot: any) => {
    if (!slot || !slot.monthDate) return 'N/A'
    return paymentSlotService.formatMonthDate(slot.monthDate)
  }

  const renderEntityLink = (path: 'members' | 'groups', id: number | undefined, label?: string) => {
    if (!label) return 'N/A'
    if (!id) return label
    return (
      <Link to={`/${path}/${id}`} className="payment-table-entity-link">
        {label}
      </Link>
    )
  }

  const renderHeader = (field: PaymentSortField, label: string) => {
    if (!onSort) {
      return <th>{label}</th>
    }

    return (
      <th
        className="sortable"
        aria-sort={sortField === field ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
      >
        <button type="button" className="sort-header-btn" onClick={() => onSort(field)}>
          {label}
          {sortField === field && (
            <span className="sort-indicator" aria-hidden="true">
              {sortDirection === 'asc' ? '↑' : '↓'}
            </span>
          )}
        </button>
      </th>
    )
  }

  if (payments.length === 0) {
    return (
      <div className="payment-table-empty-state">
        <p>No payments found</p>
      </div>
    )
  }

  return (
    <div className="payment-table-container">
      <div className="payment-table-responsive">
        <table className="payment-table">
          <thead>
            <tr>
              {renderHeader('paymentDate', 'Payment Date')}
              {renderHeader('firstName', 'First Name')}
              {renderHeader('lastName', 'Last Name')}
              {renderHeader('group', 'Group')}
              {renderHeader('slot', 'Slot')}
              {renderHeader('amount', 'Amount')}
              {renderHeader('senderBank', "Sender's Bank")}
              {renderHeader('receiverBank', "Receiver's Bank")}
              {renderHeader('status', 'Status')}
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => (
              <tr key={payment.id}>
                <td>{formatPaymentDate(payment.paymentDate)}</td>
                <td>{renderEntityLink('members', payment.memberId, payment.member?.firstName)}</td>
                <td>{renderEntityLink('members', payment.memberId, payment.member?.lastName)}</td>
                <td>{renderEntityLink('groups', payment.groupId, payment.group?.name)}</td>
                <td>{formatSlot(payment.slot)}</td>
                <td className="payment-table-amount">{formatAmount(payment.amount)}</td>
                <td>
                  {payment.paymentMethod === 'bank_transfer' 
                    ? (payment.senderBank?.name || 'N/A')
                    : 'N/A'
                  }
                </td>
                <td>
                  {payment.paymentMethod === 'bank_transfer' 
                    ? (payment.receiverBank?.name || 'N/A')
                    : 'N/A'
                  }
                </td>
                <td>
                  <PaymentStatusEditor
                    payment={payment}
                    onStatusUpdate={onStatusUpdate || (() => {})}
                    canEdit={canManagePayments}
                  />
                </td>
                <td className="payment-table-actions">
                  <button
                    className="payment-table-action-btn payment-table-action-view"
                    onClick={() => onView(payment)}
                    title="View Details"
                  >
                    <Eye size={16} />
                  </button>
                  {onGenerateReceipt && (
                    <button
                      className="payment-table-action-btn payment-table-action-receipt"
                      onClick={() => onGenerateReceipt(payment)}
                      title="Generate Receipt"
                    >
                      <FileText size={16} />
                    </button>
                  )}
                  {canManagePayments && onEdit && (
                    <button
                      className="payment-table-action-btn payment-table-action-edit"
                      onClick={() => onEdit(payment)}
                      title="Edit Payment"
                    >
                      <Edit size={16} />
                    </button>
                  )}
                  {canManagePayments && onDelete && (
                    <button
                      className="payment-table-action-btn payment-table-action-delete"
                      onClick={() => onDelete(payment)}
                      title="Delete Payment"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default PaymentTable
