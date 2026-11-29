import { FieldContainer } from '@/components/ui/field-container'
import { FieldLabel } from '@/components/ui/field-label'
import { FieldDescription } from '@/components/ui/field-description'
import type { CellComponent, FieldController, FieldControllerConfig } from '../../types'

type StoredFile = { url?: string | null; filename?: string | null; filesize?: number | null } | null

const sizeLabel = (bytes?: number | null) => (bytes ? `${Math.max(1, Math.round(bytes / 1024))} KB` : '')

/** A stored file is shown as a link. Files are added from the page that owns them, not from this record form. */
export function Field({ field, value }: { field: { path: string; label: string; description?: string | null }; value?: StoredFile }) {
  return (
    <FieldContainer>
      <FieldLabel htmlFor={`field-${field.path}`}>{field.label}</FieldLabel>
      {field.description && <FieldDescription>{field.description}</FieldDescription>}
      {value?.url ? (
        <a id={`field-${field.path}`} href={value.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-2 md:min-h-9">
          {value.filename || 'Open file'}{value.filesize ? ` · ${sizeLabel(value.filesize)}` : ''}
        </a>
      ) : (
        <p id={`field-${field.path}`} className="text-sm text-muted-foreground">No file</p>
      )}
    </FieldContainer>
  )
}

export const Cell: CellComponent<typeof controller> = ({ value, field, item }: { value?: any; field: any; item: Record<string, unknown> }) => {
  const shown = (value !== undefined ? value : item?.[field?.path]) as StoredFile
  return shown?.filename ? <span className="text-sm">{shown.filename}</span> : null
}

export function controller(config: FieldControllerConfig): FieldController<StoredFile> {
  return {
    path: config.path,
    label: config.label,
    description: config.description,
    graphqlSelection: `${config.path} { url filename filesize }`,
    defaultValue: null,
    deserialize: (item: any) => item[config.path] ?? null,
    serialize: () => ({}),
  }
}
