import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

export interface PdfExportOptions {
  repoName: string
  title: string
  summary?: string
  sections?: string[]
  content: string
}

function cleanInlineMarkdown(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\\\|/g, '|')
    // Replace non-Latin1 emojis/symbols that standard PDF fonts cannot encode cleanly
    .replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split(/(?<!\\)\|/).map((cell) => cleanInlineMarkdown(cell))
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed.includes('|')) return false
  return /^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(trimmed)
}

export function exportDocumentationToPdf(opts: PdfExportOptions): number {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()

  const marginX = 14
  const headerH = 16
  const footerH = 14
  const contentWidth = pageWidth - marginX * 2
  const maxY = pageHeight - footerH
  let cursorY = headerH + 2

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > maxY) {
      pdf.addPage()
      cursorY = headerH + 2
    }
  }

  // ------------------------------------------------------------------
  // 1. Cover Banner on Page 1 (Title + Description of Sections)
  // ------------------------------------------------------------------
  const cleanTitle = cleanInlineMarkdown(opts.title || `${opts.repoName} — Project Documentation`)
    .replace(/\bMaster\s+/gi, '')
    .trim()

  const sectionListText =
    opts.sections && opts.sections.length > 0
      ? `Covers: ${opts.sections.map((s) => cleanInlineMarkdown(s)).join(', ')}.`
      : cleanInlineMarkdown(opts.summary || '')
          .replace(/\bmaster\b/gi, 'technical')
          .replace(/\s+/g, ' ')
          .trim()

  const summaryLines = sectionListText
    ? pdf.splitTextToSize(sectionListText, contentWidth - 14)
    : []
  const bannerHeight = 18 + summaryLines.length * 4.5
  pdf.setFillColor(241, 245, 249) // slate-100
  pdf.setDrawColor(203, 213, 225) // slate-300
  pdf.roundedRect(marginX, cursorY, contentWidth, bannerHeight, 3, 3, 'FD')

  // Accent bar on top of cover banner
  pdf.setFillColor(79, 70, 229) // indigo-600
  pdf.rect(marginX, cursorY, contentWidth, 2, 'F')

  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(15)
  pdf.setTextColor(15, 23, 42)
  pdf.text(cleanTitle, marginX + 6, cursorY + 10.5, { maxWidth: contentWidth - 12 })

  if (summaryLines.length > 0) {
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9.5)
    pdf.setTextColor(71, 85, 105)
    pdf.text(summaryLines, marginX + 6, cursorY + 17)
  }

  cursorY += bannerHeight + 7

  // ------------------------------------------------------------------
  // 2. Parse Markdown & Render Vector Elements
  // ------------------------------------------------------------------
  const lines = opts.content.replace(/\r\n/g, '\n').split('\n')
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(trimmed)) {
      ensureSpace(6)
      pdf.setDrawColor(226, 232, 240)
      pdf.setLineWidth(0.3)
      pdf.line(marginX, cursorY + 2, pageWidth - marginX, cursorY + 2)
      cursorY += 6
      i++
      continue
    }

    // Code block ```
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i].replace(/[^\x20-\x7E\t]/g, ''))
        i++
      }
      i++ // skip closing ```

      if (codeLines.length > 0) {
        pdf.setFont('courier', 'normal')
        pdf.setFontSize(8)
        const wrappedCode: string[] = []
        for (const cl of codeLines) {
          const split = pdf.splitTextToSize(cl || ' ', contentWidth - 10)
          wrappedCode.push(...split)
        }

        let idx = 0
        while (idx < wrappedCode.length) {
          const availLines = Math.max(3, Math.floor((maxY - cursorY - 6) / 3.8))
          const chunk = wrappedCode.slice(idx, idx + availLines)
          if (chunk.length === 0) {
            pdf.addPage()
            cursorY = headerH + 2
            continue
          }
          const boxH = chunk.length * 3.8 + 6
          pdf.setFillColor(15, 23, 42)
          pdf.roundedRect(marginX, cursorY, contentWidth, boxH, 2, 2, 'F')
          pdf.setTextColor(226, 232, 240)
          pdf.text(chunk, marginX + 5, cursorY + 5)
          cursorY += boxH + 4
          idx += chunk.length
          if (idx < wrappedCode.length) {
            pdf.addPage()
            cursorY = headerH + 2
          }
        }
      }
      continue
    }

    // Markdown Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(line)
      i += 2
      const body: string[][] = []
      while (i < lines.length && lines[i].trim().includes('|') && !isTableSeparator(lines[i])) {
        const row = splitTableRow(lines[i])
        if (row.length > 0) {
          // Pad or trim to match header count
          while (row.length < headers.length) row.push('')
          body.push(row.slice(0, headers.length))
        }
        i++
      }

      if (body.length > 0) {
        ensureSpace(22)
        autoTable(pdf, {
          startY: cursorY,
          head: [headers],
          body,
          margin: { top: headerH + 2, bottom: footerH + 2, left: marginX, right: marginX },
          theme: 'grid',
          styles: {
            font: 'helvetica',
            fontSize: 8.2,
            cellPadding: 2.5,
            textColor: [51, 65, 85],
            lineColor: [226, 232, 240],
            lineWidth: 0.2,
            overflow: 'linebreak',
            valign: 'top',
          },
          headStyles: {
            fillColor: [241, 245, 249],
            textColor: [15, 23, 42],
            fontStyle: 'bold',
            fontSize: 8,
          },
          alternateRowStyles: {
            fillColor: [248, 250, 252],
          },
          didParseCell: (data) => {
            if (data.section === 'body') {
              const val = String(data.cell.raw || '').trim().toUpperCase()
              if (val === 'GET') {
                data.cell.styles.textColor = [5, 150, 105]
                data.cell.styles.fontStyle = 'bold'
              } else if (val === 'POST') {
                data.cell.styles.textColor = [37, 99, 235]
                data.cell.styles.fontStyle = 'bold'
              } else if (val === 'PUT' || val === 'PATCH') {
                data.cell.styles.textColor = [217, 119, 6]
                data.cell.styles.fontStyle = 'bold'
              } else if (val === 'DELETE') {
                data.cell.styles.textColor = [225, 29, 72]
                data.cell.styles.fontStyle = 'bold'
              }
            }
          },
        })
        cursorY = ((pdf as any).lastAutoTable?.finalY || cursorY) + 5
      }
      continue
    }

    // Headings (#, ##, ###)
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const headingText = cleanInlineMarkdown(headingMatch[2])
      if (!headingText || /^API Reference$/i.test(headingText)) {
        i++
        continue
      }
      // Skip duplicate top-level "# Repo — Master Project Documentation" since cover banner shows it
      if (level === 1 && /Project Documentation/i.test(headingText)) {
        i++
        continue
      }

      if (level === 1 || level === 2) {
        ensureSpace(16)
        cursorY += 2
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(level === 1 ? 13 : 12)
        pdf.setTextColor(79, 70, 229)
        const hLines = pdf.splitTextToSize(headingText, contentWidth)
        pdf.text(hLines, marginX, cursorY + 4)
        cursorY += hLines.length * 5.2 + 2
        pdf.setDrawColor(226, 232, 240)
        pdf.setLineWidth(0.35)
        pdf.line(marginX, cursorY, pageWidth - marginX, cursorY)
        cursorY += 4
      } else {
        ensureSpace(12)
        cursorY += 1.5
        pdf.setFont('helvetica', 'bold')
        pdf.setFontSize(10.5)
        pdf.setTextColor(15, 23, 42)
        const hLines = pdf.splitTextToSize(headingText, contentWidth)
        pdf.text(hLines, marginX, cursorY + 3.5)
        cursorY += hLines.length * 4.5 + 2.5
      }
      i++
      continue
    }

    // Blockquote (>)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        const q = cleanInlineMarkdown(lines[i].trim().replace(/^>\s?/, ''))
        if (q) quoteLines.push(q)
        i++
      }
      if (quoteLines.length > 0) {
        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(9.2)
        const wrappedAll: string[] = []
        quoteLines.forEach((ql) => {
          wrappedAll.push(...pdf.splitTextToSize(`• ${ql}`, contentWidth - 10))
        })
        const boxH = wrappedAll.length * 4.3 + 5
        ensureSpace(Math.min(boxH, 40))
        if (cursorY + boxH <= maxY) {
          pdf.setFillColor(248, 250, 252)
          pdf.setDrawColor(226, 232, 240)
          pdf.roundedRect(marginX, cursorY, contentWidth, boxH, 2, 2, 'FD')
          pdf.setTextColor(51, 65, 85)
          pdf.text(wrappedAll, marginX + 5, cursorY + 5)
          cursorY += boxH + 3.5
        } else {
          for (const wl of wrappedAll) {
            ensureSpace(5)
            pdf.setTextColor(51, 65, 85)
            pdf.text(wl, marginX + 4, cursorY + 3.5)
            cursorY += 4.3
          }
          cursorY += 2
        }
      }
      continue
    }

    // Bullet or numbered list
    const listMatch = trimmed.match(/^([-*]|\d+\.)\s+(.+)$/)
    if (listMatch) {
      const bullet = listMatch[1] === '-' || listMatch[1] === '*' ? '•' : listMatch[1]
      const text = cleanInlineMarkdown(listMatch[2])
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(9.5)
      const wrapped = pdf.splitTextToSize(text, contentWidth - 8)
      ensureSpace(wrapped.length * 4.5 + 2)
      pdf.setTextColor(79, 70, 229)
      pdf.setFont('helvetica', 'bold')
      pdf.text(bullet, marginX + 1.5, cursorY + 3.5)
      pdf.setFont('helvetica', 'normal')
      pdf.setTextColor(51, 65, 85)
      pdf.text(wrapped, marginX + 6.5, cursorY + 3.5)
      cursorY += wrapped.length * 4.5 + 1.8
      i++
      continue
    }

    // Regular paragraph
    const paraLines: string[] = [trimmed]
    i++
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('>') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('|') &&
      !/^([-*]|\d+\.)\s+/.test(lines[i].trim()) &&
      !/^[-*_]{3,}$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim())
      i++
    }
    const paraText = cleanInlineMarkdown(paraLines.join(' '))
    if (paraText) {
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(9.5)
      pdf.setTextColor(51, 65, 85)
      const wrapped = pdf.splitTextToSize(paraText, contentWidth)
      for (const wl of wrapped) {
        ensureSpace(5)
        pdf.text(wl, marginX, cursorY + 3.5)
        cursorY += 4.5
      }
      cursorY += 2
    }
  }

  // ------------------------------------------------------------------
  // 3. Apply AutoDocOps Header & Footer on Every Page
  // ------------------------------------------------------------------
  const totalPages = pdf.getNumberOfPages()
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p)

    // Top Header
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(9)
    pdf.setTextColor(79, 70, 229)
    pdf.text('AutoDocOps', marginX, 9)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8.5)
    pdf.setTextColor(100, 116, 139)
    pdf.text(`${opts.repoName} — Project Documentation`, pageWidth - marginX, 9, { align: 'right' })
    pdf.setDrawColor(226, 232, 240)
    pdf.setLineWidth(0.3)
    pdf.line(marginX, 11.5, pageWidth - marginX, 11.5)

    // Bottom Footer
    pdf.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(8.5)
    pdf.setTextColor(79, 70, 229)
    pdf.text('AutoDocOps', marginX, pageHeight - 6)
    pdf.setFont('helvetica', 'normal')
    pdf.setTextColor(100, 116, 139)
    pdf.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 6, { align: 'right' })
  }

  pdf.save(`${opts.repoName}_AutoDocOps_Documentation.pdf`)
  return totalPages
}
