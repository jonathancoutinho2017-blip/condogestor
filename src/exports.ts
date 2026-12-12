import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { AuditEntry, Expense, Reservation } from './types';
import { fmtBRL, fmtDate } from './utils';

const AZUL: [number, number, number] = [15, 27, 61];

function rodape(doc: jsPDF) {
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120, 120, 120);
    doc.text(`CondoGestor · Página ${i} de ${total}`, doc.internal.pageSize.getWidth() - 10, doc.internal.pageSize.getHeight() - 8, { align: 'right' });
  }
}

function cabecalho(doc: jsPDF, titulo: string, subtitulo: string) {
  doc.setFillColor(...AZUL);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.setFont('helvetica', 'bold');
  doc.text(titulo, 14, 14);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(subtitulo, 14, 22);
  doc.setTextColor(40, 40, 40);
}

export function exportarDespesasPDF(
  despesas: Expense[],
  resumo: { receitas: number; despesas: number; saldo: number; inadimplencia: number },
) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  cabecalho(doc, 'Relatório Financeiro', `CondoGestor · Gerado em ${new Date().toLocaleDateString('pt-BR')}`);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Resumo do período', 14, 40);
  doc.setFont('helvetica', 'normal');
  const linhas = [
    `Receitas estimadas: ${fmtBRL(resumo.receitas)}`,
    `Despesas lançadas: ${fmtBRL(resumo.despesas)}`,
    `Saldo: ${fmtBRL(resumo.saldo)}`,
    `Inadimplência: ${resumo.inadimplencia.toFixed(1).replace('.', ',')}%`,
  ];
  linhas.forEach((linha, i) => doc.text(linha, 14, 47 + i * 6));

  autoTable(doc, {
    startY: 74,
    head: [['Data', 'Descrição', 'Categoria', 'Status', 'Valor']],
    body: despesas.map((d) => [fmtDate(d.data), d.descricao, d.categoria, d.status === 'pago' ? 'Pago' : 'Pendente', fmtBRL(d.valor)]),
    theme: 'grid',
    headStyles: { fillColor: AZUL, textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 8 },
    columnStyles: { 4: { halign: 'right' } },
    margin: { left: 14, right: 14 },
  });
  rodape(doc);
  doc.save('condogestor-relatorio-financeiro.pdf');
}

export function exportarDespesasExcel(despesas: Expense[]) {
  const linhas = despesas.map((d) => ({
    Data: fmtDate(d.data),
    Descricao: d.descricao,
    Categoria: d.categoria,
    Status: d.status === 'pago' ? 'Pago' : 'Pendente',
    Valor: d.valor,
  }));
  const planilha = XLSX.utils.json_to_sheet(linhas);
  planilha['!cols'] = [{ wch: 14 }, { wch: 38 }, { wch: 18 }, { wch: 12 }, { wch: 14 }];
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, planilha, 'Despesas');
  XLSX.writeFile(livro, 'condogestor-despesas.xlsx');
}

export function exportarAuditoriaPDF(audit: AuditEntry[]) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  cabecalho(doc, 'Relatório de Auditoria', `CondoGestor · ${audit.length} ações registradas`);
  autoTable(doc, {
    startY: 40,
    head: [['Data', 'Hora', 'Usuario', 'Perfil', 'Acao', 'Detalhe']],
    body: audit.map((a) => [fmtDate(a.data), a.hora, a.usuario, a.papel, a.acao, a.detalhe ?? '']),
    theme: 'grid',
    headStyles: { fillColor: AZUL, textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 7.5 },
    margin: { left: 12, right: 12 },
  });
  rodape(doc);
  doc.save('condogestor-auditoria.pdf');
}

export function exportarReservasExcel(reservas: Reservation[]) {
  const linhas = reservas.map((r) => ({
    Area: r.area,
    Data: fmtDate(r.data),
    Inicio: r.inicio,
    Fim: r.fim,
    Solicitante: r.solicitante,
    Unidade: r.unidade,
    Convidados: r.convidados,
    Status: r.status,
    Valor: r.valor ?? 0,
    Pagamento: r.pagamentoStatus ?? 'nao_cobrado',
  }));
  const planilha = XLSX.utils.json_to_sheet(linhas);
  planilha['!cols'] = [{ wch: 22 }, { wch: 14 }, { wch: 10 }, { wch: 10 }, { wch: 22 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 16 }];
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, planilha, 'Reservas');
  XLSX.writeFile(livro, 'condogestor-reservas.xlsx');
}
