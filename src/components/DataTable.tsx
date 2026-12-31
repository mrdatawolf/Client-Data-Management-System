"use client";

import { useState, useMemo, useRef, useEffect, Fragment, type ReactNode } from "react";
import { copyToClipboard } from "@/lib/clipboard";

interface Column {
  key: string;
  label: string;
  type?: 'text' | 'password' | 'number' | 'date' | 'ip' | 'email' | 'url' | 'checkbox' | 'select';
  options?: string[];
  sortable?: boolean;
  filterable?: boolean;
  hidden?: boolean;
  /** Defaults to true; a function decides per row */
  editable?: boolean | ((row: any) => boolean);
  width?: string; // CSS width value e.g., '100px', '8rem', etc.
  group?: string; // Group label for visually grouping related columns
}

export interface SortConfig {
  key: string;
  direction: 'asc' | 'desc';
}

interface DataTableProps {
  data: any[];
  columns: Column[];
  onEdit?: (row: any) => void;
  onAdd?: () => void;
  onInactivate?: (row: any) => Promise<boolean> | boolean;
  rowsPerPageOptions?: number[];
  enablePasswordMasking?: boolean;
  enableSearch?: boolean;
  enableFilters?: boolean;
  enableExport?: boolean;
  copyReadOnly?: boolean;
  // Sort persistence props
  tableId?: string;
  defaultSort?: SortConfig;
  onSortChange?: (tableId: string, sortConfig: SortConfig | null) => void;
  // Inline editing props
  editable?: boolean;
  onCellEdit?: (row: any, columnKey: string, newValue: any, originalRow: any) => Promise<boolean> | boolean;
  // Expandable row props
  expandable?: boolean;
  expandedRowRenderer?: (row: any) => ReactNode;
  // Pagination control
  hidePagination?: boolean;
}

export function DataTable({
  data,
  columns,
  onEdit,
  onAdd,
  onInactivate,
  rowsPerPageOptions = [50, 100, 200],
  enablePasswordMasking = true,
  enableSearch = true,
  enableFilters = true,
  enableExport = true,
  copyReadOnly = false,
  tableId,
  defaultSort,
  onSortChange,
  editable = false,
  onCellEdit,
  expandable = false,
  expandedRowRenderer,
  hidePagination = false,
}: DataTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortConfig, setSortConfig] = useState<SortConfig | null>(defaultSort || null);
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(rowsPerPageOptions[0]);
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({});

  // Expandable rows state
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());

  const toggleRowExpanded = (rowIndex: number) => {
    setExpandedRows(prev => {
      const next = new Set(prev);
      if (next.has(rowIndex)) {
        next.delete(rowIndex);
      } else {
        next.add(rowIndex);
      }
      return next;
    });
  };

  // Inline editing state
  const [editingCell, setEditingCell] = useState<{ rowIndex: number; columnKey: string } | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [copiedCell, setCopiedCell] = useState<string | null>(null);
  const editInputRef = useRef<HTMLInputElement>(null);
  const copiedTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Focus input when editing starts
  useEffect(() => {
    if (editingCell && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingCell]);

  // Clear any pending "Copied" indicator timeout on unmount
  useEffect(() => {
    return () => {
      if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current);
    };
  }, []);

  // Filter data based on search and column filters
  const filteredData = useMemo(() => {
    let filtered = [...data];

    // Apply search
    if (searchQuery && enableSearch) {
      const lowerQuery = searchQuery.toLowerCase();
      filtered = filtered.filter(row =>
        columns.some(col => {
          const value = row[col.key];
          return value != null && String(value).toLowerCase().includes(lowerQuery);
        })
      );
    }

    // Apply column filters
    if (enableFilters) {
      Object.entries(columnFilters).forEach(([key, filterValue]) => {
        if (filterValue) {
          filtered = filtered.filter(row => {
            const value = row[key];
            return value != null && String(value).toLowerCase().includes(filterValue.toLowerCase());
          });
        }
      });
    }

    return filtered;
  }, [data, searchQuery, columnFilters, columns, enableSearch, enableFilters]);

  // Sort data
  const sortedData = useMemo(() => {
    if (!sortConfig) return filteredData;

    return [...filteredData].sort((a, b) => {
      const aVal = a[sortConfig.key];
      const bVal = b[sortConfig.key];

      if (aVal == null) return 1;
      if (bVal == null) return -1;

      if (typeof aVal === 'number' && typeof bVal === 'number') {
        return sortConfig.direction === 'asc' ? aVal - bVal : bVal - aVal;
      }

      const aStr = String(aVal).toLowerCase();
      const bStr = String(bVal).toLowerCase();

      if (sortConfig.direction === 'asc') {
        return aStr.localeCompare(bStr);
      } else {
        return bStr.localeCompare(aStr);
      }
    });
  }, [filteredData, sortConfig]);

  // Paginate data
  const paginatedData = useMemo(() => {
    if (hidePagination) return sortedData;
    const startIndex = (currentPage - 1) * rowsPerPage;
    const endIndex = startIndex + rowsPerPage;
    return sortedData.slice(startIndex, endIndex);
  }, [sortedData, currentPage, rowsPerPage, hidePagination]);

  const totalPages = hidePagination ? 1 : Math.ceil(sortedData.length / rowsPerPage);

  const handleSort = (key: string) => {
    setSortConfig(prev => {
      let newConfig: SortConfig | null;
      if (!prev || prev.key !== key) {
        newConfig = { key, direction: 'asc' };
      } else if (prev.direction === 'asc') {
        newConfig = { key, direction: 'desc' };
      } else {
        newConfig = null;
      }
      // Notify parent of sort change for persistence
      if (onSortChange && tableId) {
        onSortChange(tableId, newConfig);
      }
      return newConfig;
    });
  };

  const handleExport = () => {
    // Simple CSV export
    const headers = columns.filter(c => !c.hidden).map(c => c.label).join(',');
    const rows = sortedData.map(row =>
      columns.filter(c => !c.hidden).map(c => {
        const value = row[c.key];
        // Mask passwords in export
        if (c.type === 'password' && enablePasswordMasking) {
          return '••••••••';
        }
        return `"${value || ''}"`;
      }).join(',')
    ).join('\n');

    const csv = `${headers}\n${rows}`;
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `data-export-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Checkbox toggle handler (single-click to toggle 0/1)
  const handleCheckboxToggle = async (rowIndex: number, columnKey: string, currentValue: any, row: any) => {
    if (!editable || !onCellEdit || isSaving) return;
    const newValue = currentValue === 1 ? 0 : 1;
    setIsSaving(true);
    try {
      await onCellEdit(row, columnKey, newValue, row);
    } catch (error) {
      console.error('Failed to toggle checkbox:', error);
    } finally {
      setIsSaving(false);
    }
  };

  // Inline editing handlers
  const handleCellDoubleClick = (rowIndex: number, columnKey: string, currentValue: any, column: Column) => {
    if (!editable || !onCellEdit) return;
    if (column.editable === false) return;

    setEditingCell({ rowIndex, columnKey });
    setEditValue(currentValue != null ? String(currentValue) : '');
  };

  const handleCopyCell = async (rowIndex: number, columnKey: string, value: any) => {
    const ok = await copyToClipboard(String(value));
    if (!ok) return;
    setCopiedCell(`${rowIndex}-${columnKey}`);
    if (copiedTimeoutRef.current) clearTimeout(copiedTimeoutRef.current);
    copiedTimeoutRef.current = setTimeout(() => setCopiedCell(null), 1500);
  };

  const handleEditSave = async () => {
    if (!editingCell || !onCellEdit || isSaving) return;

    const row = paginatedData[editingCell.rowIndex];
    const originalValue = row[editingCell.columnKey];

    // Don't save if value hasn't changed
    if (String(originalValue || '') === editValue) {
      setEditingCell(null);
      setEditValue('');
      return;
    }

    setIsSaving(true);
    try {
      const success = await onCellEdit(row, editingCell.columnKey, editValue, row);
      if (success) {
        setEditingCell(null);
        setEditValue('');
      }
    } catch (error) {
      console.error('Failed to save edit:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditCancel = () => {
    setEditingCell(null);
    setEditValue('');
  };

  const handleEditKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleEditSave();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleEditCancel();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      handleEditSave();
    }
  };

  const visibleColumns = columns.filter(c => !c.hidden);
  const isEditable = editable && onCellEdit;
  const hasActions = onEdit || onInactivate;

  return (
    <div className="flex flex-col h-full gap-4">
      {/* Toolbar */}
      <div className="flex gap-3 flex-wrap items-center">
        {/* Search */}
        {enableSearch && (
          <input
            type="text"
            placeholder="Search all fields..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            className="flex-1 min-w-[250px] px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400"
          />
        )}

        {/* Action Buttons */}
        <div className="flex gap-2">
          {onAdd && (
            <button
              onClick={onAdd}
              className="px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-white border-none rounded-md text-sm font-medium cursor-pointer transition-colors"
            >
              + Add New
            </button>
          )}
          {enableExport && (
            <button
              onClick={handleExport}
              className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white border-none rounded-md text-sm font-medium cursor-pointer transition-colors"
            >
              Export CSV
            </button>
          )}
        </div>

        {/* Edit mode indicator */}
        {isEditable && (
          <div className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 px-2 py-1 rounded">
            Double-click cells to edit
          </div>
        )}
      </div>

      {/* Table Container */}
      <div className="flex-1 overflow-auto border border-gray-200 dark:border-gray-700 rounded-md">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 bg-gray-50 dark:bg-gray-900 z-10">
            <tr className="border-b-2 border-gray-200 dark:border-gray-700">
              {expandable && expandedRowRenderer && (
                <th className="px-2 py-3 w-8"></th>
              )}
              {visibleColumns.map((col) => (
                <th
                  key={col.key}
                  onClick={() => col.sortable !== false && handleSort(col.key)}
                  className={`px-4 py-3 text-left font-semibold text-xs text-gray-700 dark:text-gray-300 whitespace-nowrap select-none ${col.sortable !== false ? 'cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800' : ''}`}
                  style={col.width ? { width: col.width, minWidth: col.width, maxWidth: col.width } : undefined}
                >
                  <div className="flex items-center gap-2">
                    {col.group && <span className="text-[0.6rem] text-gray-400 dark:text-gray-500 mr-1">{col.group}:</span>}
                    {col.label}
                    {sortConfig?.key === col.key && (
                      <span>{sortConfig.direction === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>
              ))}
              {hasActions && (
                <th className="px-4 py-3 text-right font-semibold text-xs text-gray-700 dark:text-gray-300">
                  Actions
                </th>
              )}
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-gray-800">
            {paginatedData.length > 0 ? (
              paginatedData.map((row, rowIndex) => {
                const isExpanded = expandedRows.has(rowIndex);
                const isExpandableRow = expandable && expandedRowRenderer;
                const totalCols = visibleColumns.length + (hasActions ? 1 : 0) + (isExpandableRow ? 1 : 0);

                return (
                  <Fragment key={rowIndex}>
                    <tr className="border-b border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700">
                      {isExpandableRow && (
                        <td className="px-2 py-3 w-8 text-center">
                          <button
                            onClick={() => toggleRowExpanded(rowIndex)}
                            className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 bg-transparent border-none cursor-pointer text-sm leading-none p-1"
                            title={isExpanded ? 'Collapse' : 'Expand'}
                          >
                            {isExpanded ? '\u25BC' : '\u25B6'}
                          </button>
                        </td>
                      )}
                      {visibleColumns.map((col) => {
                        const value = row[col.key];
                        const isPassword = col.type === 'password';
                        const isCheckbox = col.type === 'checkbox';
                        const isEditingThis = editingCell?.rowIndex === rowIndex && editingCell?.columnKey === col.key;
                        const isCellEditable = isEditable && (typeof col.editable === 'function' ? col.editable(row) : col.editable !== false);
                        const isCopiedThis = copiedCell === `${rowIndex}-${col.key}`;
                        const hasValue = value !== null && value !== undefined && value !== '';
                        const showCopy = (isCellEditable || copyReadOnly) && !isCheckbox && hasValue;

                        return (
                          <td
                            key={col.key}
                            onDoubleClick={() => !isCheckbox && isCellEditable && handleCellDoubleClick(rowIndex, col.key, value, col)}
                            className={`px-4 py-3 ${col.width ? '' : 'max-w-[300px]'} overflow-hidden text-ellipsis whitespace-nowrap text-gray-900 dark:text-gray-100 ${col.type === 'ip' ? 'font-mono' : ''} ${isCheckbox ? 'text-center' : ''} ${isCellEditable && !isEditingThis && !isCheckbox ? 'cursor-text hover:bg-blue-50 dark:hover:bg-blue-900/20' : ''}`}
                            style={col.width ? { width: col.width, minWidth: col.width, maxWidth: col.width } : undefined}
                          >
                            {isCheckbox ? (
                              <input
                                type="checkbox"
                                checked={value === 1 || value === '1'}
                                onChange={() => isCellEditable && handleCheckboxToggle(rowIndex, col.key, value === 1 || value === '1' ? 1 : 0, row)}
                                disabled={!isCellEditable || isSaving}
                                className={`w-4 h-4 accent-blue-500 ${isCellEditable ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'}`}
                              />
                            ) : isEditingThis && col.type === 'select' && col.options ? (
                              <div className="relative">
                                <select
                                  value={editValue}
                                  onChange={(e) => { setEditValue(e.target.value); }}
                                  onBlur={handleEditSave}
                                  onKeyDown={handleEditKeyDown}
                                  disabled={isSaving}
                                  className={`min-w-[150px] px-2 py-1 text-sm border-2 border-blue-500 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none shadow-lg ${isSaving ? 'opacity-50' : ''}`}
                                  autoFocus
                                >
                                  <option value="">-- Select --</option>
                                  {col.options.map(opt => (
                                    <option key={opt} value={opt}>{opt}</option>
                                  ))}
                                </select>
                              </div>
                            ) : isEditingThis ? (
                              <div className="relative">
                                <input
                                  ref={editInputRef}
                                  type={isPassword ? 'text' : col.type === 'number' ? 'number' : 'text'}
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  onKeyDown={handleEditKeyDown}
                                  onBlur={handleEditSave}
                                  disabled={isSaving}
                                  className={`min-w-[200px] w-max px-2 py-1 text-sm border-2 border-blue-500 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none shadow-lg ${isSaving ? 'opacity-50' : ''}`}
                                  autoFocus
                                />
                                {isSaving && (
                                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-blue-500 animate-pulse">...</span>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 min-w-0">
                                {isPassword && enablePasswordMasking ? (
                                  <span
                                    className="font-mono truncate"
                                    title={isCellEditable ? 'Double-click to reveal & edit' : undefined}
                                  >
                                    {'•'.repeat(8)}
                                  </span>
                                ) : col.type === 'url' && value ? (
                                  <a
                                    href={value}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="truncate text-blue-500 dark:text-blue-400 underline hover:text-blue-600 dark:hover:text-blue-300"
                                  >
                                    {value}
                                  </a>
                                ) : (
                                  <span className="truncate" title={String(value || '')}>{value || '-'}</span>
                                )}
                                {showCopy && (
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); handleCopyCell(rowIndex, col.key, value); }}
                                    onDoubleClick={(e) => e.stopPropagation()}
                                    title={isCopiedThis ? 'Copied!' : `Copy ${col.label}`}
                                    aria-label={`Copy ${col.label}`}
                                    className={`shrink-0 p-0.5 rounded border-none bg-transparent cursor-pointer transition-colors ${isCopiedThis ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-400 hover:text-gray-700 hover:bg-gray-200 dark:text-gray-500 dark:hover:text-gray-200 dark:hover:bg-gray-600'}`}
                                  >
                                    {isCopiedThis ? (
                                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5" aria-hidden="true">
                                        <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z" clipRule="evenodd" />
                                      </svg>
                                    ) : (
                                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-3.5 h-3.5" aria-hidden="true">
                                        <rect x="7" y="7" width="10" height="10" rx="1.5" />
                                        <path d="M13 7V4.5A1.5 1.5 0 0 0 11.5 3h-7A1.5 1.5 0 0 0 3 4.5v7A1.5 1.5 0 0 0 4.5 13H7" />
                                      </svg>
                                    )}
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        );
                      })}
                      {hasActions && (
                        <td className="px-4 py-3 text-right">
                          <div className="flex gap-2 justify-end">
                            {onEdit && (
                              <button
                                onClick={() => onEdit(row)}
                                className="px-3 py-1.5 text-xs bg-blue-500 hover:bg-blue-600 text-white border-none rounded cursor-pointer transition-colors"
                              >
                                Edit
                              </button>
                            )}
                            {onInactivate && (
                              <button
                                onClick={async () => {
                                  if (confirm('Mark this item as inactive? It will be hidden from view.')) {
                                    await onInactivate(row);
                                  }
                                }}
                                className="px-3 py-1.5 text-xs bg-amber-500 hover:bg-amber-600 text-white border-none rounded cursor-pointer transition-colors"
                                title="Mark as inactive (hide from view)"
                              >
                                Archive
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                    {isExpandableRow && isExpanded && (
                      <tr className="bg-gray-50 dark:bg-gray-900/50">
                        <td colSpan={totalCols} className="px-6 py-3">
                          {expandedRowRenderer(row)}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            ) : (
              <tr>
                <td
                  colSpan={visibleColumns.length + (hasActions ? 1 : 0) + (expandable && expandedRowRenderer ? 1 : 0)}
                  className="p-12 text-center text-gray-400 dark:text-gray-500 italic"
                >
                  {searchQuery || Object.keys(columnFilters).length > 0
                    ? 'No results found'
                    : 'No data available'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {!hidePagination && <div className="flex justify-between items-center text-sm">
        <div className="text-gray-500 dark:text-gray-400">
          Showing {Math.min((currentPage - 1) * rowsPerPage + 1, sortedData.length)} to{' '}
          {Math.min(currentPage * rowsPerPage, sortedData.length)} of {sortedData.length} records
          {searchQuery || Object.keys(columnFilters).length > 0 ? ` (filtered from ${data.length} total)` : ''}
        </div>

        <div className="flex gap-2 items-center">
          <label className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
            Rows per page:
            <select
              value={rowsPerPage}
              onChange={(e) => {
                setRowsPerPage(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="px-2 py-1 border border-gray-300 dark:border-gray-600 rounded text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
            >
              {rowsPerPageOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <button
            onClick={() => setCurrentPage(1)}
            disabled={currentPage === 1}
            className={`px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded text-sm transition-colors ${
              currentPage === 1
                ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500 cursor-not-allowed'
                : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-300 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600'
            }`}
          >
            First
          </button>
          <button
            onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
            disabled={currentPage === 1}
            className={`px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded text-sm transition-colors ${
              currentPage === 1
                ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500 cursor-not-allowed'
                : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-300 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600'
            }`}
          >
            Previous
          </button>
          <span className="px-2 text-gray-700 dark:text-gray-300">
            Page {currentPage} of {totalPages || 1}
          </span>
          <button
            onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
            disabled={currentPage === totalPages || totalPages === 0}
            className={`px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded text-sm transition-colors ${
              currentPage === totalPages || totalPages === 0
                ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500 cursor-not-allowed'
                : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-300 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600'
            }`}
          >
            Next
          </button>
          <button
            onClick={() => setCurrentPage(totalPages)}
            disabled={currentPage === totalPages || totalPages === 0}
            className={`px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded text-sm transition-colors ${
              currentPage === totalPages || totalPages === 0
                ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500 cursor-not-allowed'
                : 'bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-300 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-600'
            }`}
          >
            Last
          </button>
        </div>
      </div>}
    </div>
  );
}
