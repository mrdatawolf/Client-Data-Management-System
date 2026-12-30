import { NextRequest, NextResponse } from "next/server";
import { dataErrorResponse } from "@/lib/data/api-client";
import { dataWrite, hasClientRow, invalidWrite, isClient, isRowId, validFields } from "@/lib/data/data-write";
import {
  archiveMigratedRow,
  createMigratedRow,
  readApiDataset,
  updateMigratedRow,
} from "@/lib/data/silver-datasets";

type Context = { params: Promise<{ client: string }> };

export async function GET(_request: NextRequest, context: Context) {
  try {
    const { client } = await context.params;
    if (!isClient(client)) return invalidWrite("Invalid client");
    const data = await readApiDataset("miscRows", client);
    return NextResponse.json({ data, count: data.length }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return dataErrorResponse(error);
  }
}

/**
 * @swagger
 * /api/data/misc/{client}:
 *   post:
 *     tags: [Data]
 *     summary: Add, update or archive a client's notes
 *     parameters:
 *       - { in: path, name: client, required: true, schema: { type: string } }
 *       - { in: header, name: X-BT-CSRF, required: true, schema: { type: string, enum: ['1'] } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [action]
 *             properties:
 *               action: { type: string, enum: [addRow, updateCell, deleteRow] }
 *               apiId: { type: integer }
 *               columnKey: { type: string }
 *               newValue: {}
 *               rowData: { type: object }
 *     responses:
 *       200: { description: Saved }
 *       400: { description: Invalid input }
 *       401: { description: Not authenticated }
 *       403: { description: Invalid browser request }
 *       404: { description: No matching record }
 */
export async function POST(request: NextRequest, context: Context) {
  return dataWrite(request, async ({ action, columnKey, newValue, rowData, apiId }) => {
    const { client } = await context.params;
    if (!isClient(client)) return invalidWrite("Invalid client");
    if (action === "addRow") {
      if (!validFields("miscRows", rowData)) return invalidWrite("Invalid note fields");
      const row = await createMigratedRow("miscRows", { ...rowData, Client: client });
      return NextResponse.json({ success: true, row });
    }

    if (!isRowId(apiId)) return invalidWrite("A stable apiId is required");
    if (action === "deleteRow") {
      if (!await hasClientRow("miscRows", client, apiId)) return invalidWrite("Record not found", 404);
      await archiveMigratedRow("miscRows", apiId);
      return NextResponse.json({ success: true });
    }
    if (action !== "updateCell" || typeof columnKey !== "string" ||
      !validFields("miscRows", { [columnKey]: newValue })) return invalidWrite("Invalid note update");
    if (!await hasClientRow("miscRows", client, apiId)) return invalidWrite("Record not found", 404);
    const row = await updateMigratedRow("miscRows", apiId, { [columnKey]: newValue ?? "" });
    return NextResponse.json({ success: true, row });
  });
}
