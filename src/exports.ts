import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { AuditEntry, Charge, Expense, RegrasEncargos, Reservation } from './types';
import {
  encargosCobranca, fmtBRL, fmtCompetencia, fmtDate, situacaoCobranca, totalPagoCobranca, valorAtualCobranca,
} from './utils';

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

const SITUACAO_COBRANCA: Record<string, string> = {
  pendente: 'Pendente', pago: 'Pago', vencido: 'Vencido', cancelado: 'Cancelado',
};
const FORMA_PAGAMENTO: Record<string, string> = {
  pix: 'Pix', dinheiro: 'Dinheiro', transferencia: 'Transferência', outro: 'Outro',
};

export function exportarPagamentosPDF(
  cobrancas: Charge[],
  resumo: { emitido: number; recebido: number; emAberto: number; vencido: number },
  regras?: RegrasEncargos,
) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  cabecalho(doc, 'Relação de Pagamentos', `CondoGestor · ${cobrancas.length} cobrança(s) · Gerado em ${new Date().toLocaleDateString('pt-BR')}`);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Resumo', 14, 40);
  doc.setFont('helvetica', 'normal');
  [
    `Total emitido: ${fmtBRL(resumo.emitido)}`,
    `Total recebido: ${fmtBRL(resumo.recebido)}`,
    `Em aberto: ${fmtBRL(resumo.emAberto)}`,
    `Vencido: ${fmtBRL(resumo.vencido)}`,
  ].forEach((linha, i) => doc.text(linha, 14, 47 + i * 6));

  autoTable(doc, {
    startY: 74,
    head: [['Unidade', 'Competência', 'Descrição', 'Vencimento', 'Situação', 'Forma', 'Valor atual']],
    body: cobrancas.map((c) => [
      c.unidade,
      fmtCompetencia(c.competencia),
      c.descricao,
      fmtDate(c.vencimento),
      SITUACAO_COBRANCA[situacaoCobranca(c)] ?? c.status,
      c.formaPagamento ? FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento : '—',
      fmtBRL(valorAtualCobranca(c, regras)),
    ]),
    theme: 'grid',
    headStyles: { fillColor: AZUL, textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 7.5 },
    columnStyles: { 6: { halign: 'right' } },
    margin: { left: 10, right: 10 },
  });
  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 74;
  doc.setFontSize(7.5);
  doc.setTextColor(110, 110, 110);
  doc.text(
    'Valor atual: cobranças pagas mostram o total recebido (com encargos aplicados); pendentes vencidas incluem multa e juros vigentes calculados na data de emissão.',
    10, Math.min(finalY + 6, 288), { maxWidth: 190 },
  );
  rodape(doc);
  doc.save('condogestor-pagamentos.pdf');
}

export function exportarPagamentosExcel(cobrancas: Charge[], regras?: RegrasEncargos) {
  const linhas = cobrancas.map((c) => {
    const encargos = encargosCobranca(c, regras);
    const pago = c.status === 'pago';
    return {
      Unidade: c.unidade,
      Competencia: c.competencia,
      Tipo: c.tipo === 'taxa' ? 'Mensal' : 'Reserva',
      Descricao: c.descricao,
      Vencimento: fmtDate(c.vencimento),
      Situacao: SITUACAO_COBRANCA[situacaoCobranca(c)] ?? c.status,
      FormaPagamento: c.formaPagamento ? FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento : '',
      ValorOriginal: c.valor,
      Multa: pago ? (c.multaAplicada ?? 0) : encargos.multa,
      Juros: pago ? (c.jurosAplicados ?? 0) : encargos.juros,
      DiasAtraso: pago ? '' : encargos.diasAtraso,
      ValorAtual: valorAtualCobranca(c, regras),
      PagoEm: c.pagoEm ? new Date(c.pagoEm).toLocaleString('pt-BR') : '',
      ConfirmadoPor: c.confirmadoPor ?? '',
      Observacao: c.observacao ?? '',
    };
  });
  const planilha = XLSX.utils.json_to_sheet(linhas);
  planilha['!cols'] = [{ wch: 10 }, { wch: 12 }, { wch: 10 }, { wch: 36 }, { wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 13 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 18 }, { wch: 22 }, { wch: 30 }];
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, planilha, 'Pagamentos');
  XLSX.writeFile(livro, 'condogestor-pagamentos.xlsx');
}

export function exportarComprovantePagamento(cobranca: Charge) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  cabecalho(doc, 'Comprovante de Pagamento', `CondoGestor · Emitido em ${new Date().toLocaleString('pt-BR')}`);
  const totalPago = totalPagoCobranca(cobranca);
  const multa = cobranca.multaAplicada ?? 0;
  const juros = cobranca.jurosAplicados ?? 0;
  const temEncargos = multa + juros > 0;

  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(187, 247, 208);
  doc.roundedRect(14, 38, 182, 26, 3, 3, 'FD');
  doc.setTextColor(22, 101, 52);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(fmtBRL(totalPago), 20, 50);
  doc.setFontSize(10);
  doc.text(`Pago · Unidade ${cobranca.unidade}${temEncargos ? ` · original ${fmtBRL(cobranca.valor)}` : ''}`, 20, 57);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(cobranca.descricao, 190, 46, { align: 'right', maxWidth: 85 });
  doc.text(`${fmtCompetencia(cobranca.competencia)} · vencimento ${fmtDate(cobranca.vencimento)}`, 190, 57, { align: 'right' });
  doc.setTextColor(40, 40, 40);

  const linhas: string[][] = [
    ['Unidade', cobranca.unidade],
    ['Competência', fmtCompetencia(cobranca.competencia)],
    ['Tipo', cobranca.tipo === 'taxa' ? 'Cobrança mensal' : 'Reserva de área'],
    ['Descrição', cobranca.descricao],
    ['Valor original', fmtBRL(cobranca.valor)],
  ];
  if (temEncargos) {
    linhas.push(['Multa por atraso', fmtBRL(multa)], ['Juros por atraso', fmtBRL(juros)]);
  }
  linhas.push(
    ['Total pago', fmtBRL(totalPago)],
    ['Forma de pagamento', FORMA_PAGAMENTO[cobranca.formaPagamento ?? 'pix'] ?? '—'],
    ['Pago em', cobranca.pagoEm ? new Date(cobranca.pagoEm).toLocaleString('pt-BR') : '—'],
    ['Confirmado por', cobranca.confirmadoPor ?? '—'],
    ['Observação', cobranca.observacao || '—'],
    ['Identificador', cobranca.id],
  );

  autoTable(doc, {
    startY: 70,
    head: [['Campo', 'Informação']],
    body: linhas,
    theme: 'grid',
    headStyles: { fillColor: AZUL, textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    columnStyles: { 0: { cellWidth: 45, fontStyle: 'bold' } },
    margin: { left: 14, right: 14 },
  });

  const itens = cobranca.itens ?? [];
  let finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  if (itens.length) {
    autoTable(doc, {
      startY: finalY + 8,
      head: [['Itens da cobrança', 'Valor']],
      body: itens.map((item) => [item.descricao, fmtBRL(item.valor)]),
      foot: [['Total pago', fmtBRL(totalPago)]],
      theme: 'grid',
      headStyles: { fillColor: AZUL, textColor: 255, fontSize: 9 },
      bodyStyles: { fontSize: 9 },
      footStyles: { fillColor: [240, 253, 244], textColor: [22, 101, 52], fontStyle: 'bold', fontSize: 9 },
      columnStyles: { 1: { halign: 'right', cellWidth: 35 } },
      margin: { left: 14, right: 14 },
    });
    finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? finalY;
  }

  doc.setFontSize(8);
  doc.setTextColor(100, 100, 100);
  doc.text(
    'Comprovante emitido pelo CondoGestor. A baixa foi confirmada manualmente por um responsável do condomínio após a verificação do recebimento.',
    14, Math.min(finalY + 12, 278), { maxWidth: 182 },
  );
  rodape(doc);
  const sufixo = `${cobranca.unidade}-${cobranca.competencia}`.replace(/[^A-Za-z0-9_-]/g, '');
  doc.save(`condogestor-comprovante-${sufixo}.pdf`);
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
