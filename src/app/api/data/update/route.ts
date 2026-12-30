import { NextRequest, NextResponse } from "next/server";
import {
  archiveMigratedRow,
  createMigratedRow,
  resolveDatasetKey,
  updateMigratedRow,
  type MigratedDatasetKey,
} from "@/lib/data/silver-datasets";
import { dataWrite, hasClientRow, invalidWrite, isClient, isRowId, validFields } from "@/lib/data/data-write";

// Companies and Misc have dedicated routes. The upstream grants can narrow
// these dashboard operations further. New datasets start read-only.
const editable = new Set<MigratedDatasetKey>([
  "acronisBackups", "adminEmails", "adminVoipLogins", "cameras", "cloudflareAdmins",
  "core", "devices", "emails", "externalInfo", "licenses", "managedInfo", "services",
  "users", "websites", "workstations",
]);

/**
 * @swagger
 * /api/data/update:
 *   post:
 *     tags: [Data]
 *     summary: Add, edit or archive a dashboard record
 *     description: Requires the configured browser origin and X-BT-CSRF header. Include client and apiId for edits and archives.
 *     parameters:
 *       - { in: header, name: X-BT-CSRF, required: true, schema: { type: string, enum: ['1'] } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [action, fileKey]
 *             properties:
 *               action: { type: string, enum: [addRow, updateCell, updateRow, deleteRow, setInactive] }
 *               fileKey: { type: string }
 *               client: { type: string }
 *               apiId: { type: integer }
 *               columnKey: { type: string }
 *               newValue: {}
 *               updates: { type: object }
 *               rowData: { type: object }
 *     responses:
 *       200: { description: Saved }
 *       400: { description: Invalid input }
 *       401: { description: Not authenticated }
 *       403: { description: Invalid browser request or disallowed action }
 *       404: { description: No matching record }
 */
export async function POST(request: NextRequest) {
  return dataWrite(request, async ({ action, fileKey, client, apiId, columnKey, newValue, updates, rowData }) => {
    const key = typeof fileKey === "string" && resolveDatasetKey(fileKey);
    if (!key) return invalidWrite("Unknown dataset");
    if (!editable.has(key) && !(key === "vms" && action === "addRow")) {
      return invalidWrite("Forbidden", 403);
    }

    if (action === "addRow") {
      if (!validFields(key, rowData, true)) return invalidWrite("Invalid row or client");
      const row = await createMigratedRow(key, rowData);
      return NextResponse.json({ success: true, row });
    }

    if (!isRowId(apiId) || !isClient(client)) return invalidWrite("Client and stable apiId required");
    if (action === "deleteRow" || action === "setInactive") {
      if (!await hasClientRow(key, client, apiId)) return invalidWrite("Record not found", 404);
      await archiveMigratedRow(key, apiId);
      return NextResponse.json({ success: true });
    }

    const values = action === "updateCell" && typeof columnKey === "string"
      ? { [columnKey]: newValue }
      : action === "updateRow" ? updates : undefined;
    if (!validFields(key, values)) return invalidWrite("Invalid action or fields");
    if (!await hasClientRow(key, client, apiId)) return invalidWrite("Record not found", 404);
    const row = await updateMigratedRow(key, apiId, values);
    return NextResponse.json({ success: true, row });
  });
}
