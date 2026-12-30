'use client'

import * as React from 'react'

export const ui = {
  card: 'ui-card',
  sectionTitle:
    'font-mono text-[12px] uppercase tracking-[0.14em] text-[var(--ui-fg-2)] border-b border-[var(--border-strong)] pb-3',
  label: 'ui-label',
  input: 'ui-input',
  select: 'ui-input',
  textarea:
    'w-full min-h-[96px] rounded-[var(--radius-md)] border border-[var(--ui-field-border)] bg-[var(--bg)] px-4 py-3 text-sm text-[var(--ui-fg)] resize-y',
}

type SectionCardProps = {
  title: string
  children: React.ReactNode
  className?: string
}

export function SectionCard({
  title,
  children,
  className = '',
}: SectionCardProps) {
  return (
    <section className={`${ui.card} space-y-6 ${className}`}>
      <h3 className={ui.sectionTitle}>{title}</h3>
      {children}
    </section>
  )
}

type SectionLabelProps = {
  children: React.ReactNode
  className?: string
}

export function SectionLabel({
  children,
  className = '',
}: SectionLabelProps) {
  return <span className={`${ui.label} ${className}`}>{children}</span>
}

type FieldBlockProps = {
  label: React.ReactNode
  children: React.ReactNode
  className?: string
}

export function FieldBlock({
  label,
  children,
  className = '',
}: FieldBlockProps) {
  return (
    <div className={`space-y-2 ${className}`}>
      <div>{label}</div>
      {children}
    </div>
  )
}

type PrimaryInputProps = React.InputHTMLAttributes<HTMLInputElement>

export function PrimaryInput({
  className = '',
  ...props
}: PrimaryInputProps) {
  return <input {...props} className={`${ui.input} ${className}`} />
}

type PrimarySelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  children: React.ReactNode
}

export function PrimarySelect({
  className = '',
  children,
  ...props
}: PrimarySelectProps) {
  return (
    <select {...props} className={`${ui.select} ${className}`}>
      {children}
    </select>
  )
}

type PrimaryTextareaProps =
  React.TextareaHTMLAttributes<HTMLTextAreaElement>

export function PrimaryTextarea({
  className = '',
  ...props
}: PrimaryTextareaProps) {
  return <textarea {...props} className={`${ui.textarea} ${className}`} />
}