import type { Client, Payment } from '../domain/model'
import { addDays, startOfDay } from '../lib/dates'
import { format, newId } from '../lib/format'
import { makeActivity, systemNow, touch, type Now } from './clients'

export const DEPOSIT_LABEL = 'Zaliczka 50%'
export const FINAL_LABEL = 'Płatność końcowa'
export const FINAL_PAYMENT_DAYS = 21

/**
 * Creates „Zaliczka 50%” (due today) and „Płatność końcowa” (due in 21 days) when the client has
 * no payments and a non-zero value. Returns the number of created payments.
 */
export function createDefaultPlanIfNeeded(client: Client, now: Now = systemNow): number {
  if (client.payments.length > 0 || client.value <= 0) return 0
  const today = startOfDay(now())
  const deposit = Math.round(client.value / 2)
  client.payments.push(
    makePayment(DEPOSIT_LABEL, deposit, today),
    makePayment(FINAL_LABEL, client.value - deposit, addDays(today, FINAL_PAYMENT_DAYS)),
  )
  return 2
}

export const makePayment = (label: string, amount: number, dueDate: Date, paidAt: Date | null = null): Payment => ({
  id: newId(), label, amount, dueDate, isPaid: paidAt !== null, paidAt,
})

export function addPayment(client: Client, label: string, amount: number, dueDate: Date, now: Now = systemNow) {
  client.payments.push(makePayment(label.trim() || 'Płatność', Math.max(0, amount), startOfDay(dueDate)))
  touch(client, now)
}

export function updatePayment(client: Client, paymentID: string, label: string, amount: number, dueDate: Date, now: Now = systemNow) {
  const payment = client.payments.find((p) => p.id === paymentID)
  if (!payment) return
  payment.label = label.trim() || 'Płatność'
  payment.amount = Math.max(0, amount)
  payment.dueDate = startOfDay(dueDate)
  touch(client, now)
}

/** Marks a payment paid / unpaid and writes a system entry to the client history. */
export function setPaid(client: Client, paymentID: string, isPaid: boolean, now: Now = systemNow) {
  const payment = client.payments.find((p) => p.id === paymentID)
  if (!payment || payment.isPaid === isPaid) return
  const date = now()
  payment.isPaid = isPaid
  payment.paidAt = isPaid ? date : null
  const amount = format.currency(payment.amount)
  client.activities.push(makeActivity('system', isPaid ? `Wpłata: ${amount} (${payment.label})` : `Cofnięto wpłatę: ${amount} (${payment.label})`, date))
  touch(client, now)
}

export function deletePayment(client: Client, paymentID: string, now: Now = systemNow) {
  client.payments = client.payments.filter((p) => p.id !== paymentID)
  touch(client, now)
}

export const isPaymentOverdue = (payment: Payment, now: Date = new Date()) =>
  !payment.isPaid && startOfDay(payment.dueDate) < startOfDay(now)
