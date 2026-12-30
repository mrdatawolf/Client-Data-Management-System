import { dataErrorResponse } from "@/lib/data/api-client";
import { dataWrite, hasClientRow, invalidWrite, isClient, isRowId, validFields } from "@/lib/data/data-write";
import { NextRequest, NextResponse } from "next/server";
import {
  createMigratedRow,
  readMigratedDataset,
  updateMigratedRow,
} from "@/lib/data/silver-datasets";

/**
 * @swagger
 * /api/data/companies:
 *   get:
 *     tags: [Data]
 *     summary: Get a company by abbreviation
 *     parameters:
 *       - name: abbrv
 *         in: query
 *         required: true
 *         schema: { type: string }
 *         description: Company abbreviation (the Abbrv column)
 *     responses:
 *       200:
 *         description: The matching company row
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 company: { $ref: '#/components/schemas/Company' }
 *       400: { description: Missing abbrv }
 *       401: { description: Not authenticated }
 *       404: { description: Company not found }
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const abbrv = searchParams.get("abbrv");

    if (!abbrv) {
      return NextResponse.json({ error: "Missing abbrv" }, { status: 400 });
    }

    const companies = await readMigratedDataset("companies");
    const company = companies.find((c) => String(c.Abbrv) === abbrv);

    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    return NextResponse.json({ company }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return dataErrorResponse(error);
  }
}

/**
 * @swagger
 * /api/data/companies:
 *   post:
 *     tags: [Data]
 *     summary: Add or update a company
 *     description: Writes to the companies table via BTClientDataAPI. Use `action` "add" (rejects duplicate Abbrv) or "update" (requires `apiId` to locate the row).
 *     parameters:
 *       - { in: header, name: X-BT-CSRF, required: true, schema: { type: string, enum: ['1'] } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [action, rowData]
 *             properties:
 *               action: { type: string, enum: [add, update] }
 *               rowData: { $ref: '#/components/schemas/Company' }
 *               apiId:
 *                 type: integer
 *                 description: Required for update — identifies the existing row
 *     responses:
 *       200: { description: Saved }
 *       400: { description: Missing rowData / apiId, or invalid action }
 *       401: { description: Not authenticated }
 *       403: { description: Invalid browser request }
 *       409: { description: A company with this abbreviation already exists }
 *       500: { description: Failed to save company }
 */
export async function POST(request: NextRequest) {
  return dataWrite(request, async ({ action, rowData, apiId }) => {
    if (!validFields("companies", rowData) || !isClient(rowData.Abbrv) ||
      typeof rowData["Company Name"] !== "string" || !rowData["Company Name"].trim()) {
      return invalidWrite("Valid company name and abbreviation required");
    }

    if (action === "add") {
      const code = rowData.Abbrv.toLowerCase();
      const existing = (await readMigratedDataset("companies")).some(
        company => String(company.Abbrv).trim().toLowerCase() === code,
      );
      if (existing) return invalidWrite("A company with this abbreviation already exists", 409);
      const company = await createMigratedRow("companies", rowData);
      return NextResponse.json({ success: true, company });
    }

    if (action !== "update" || !isRowId(apiId)) return invalidWrite("Invalid action or company apiId");
    if (!await hasClientRow("companies", rowData.Abbrv, apiId)) {
      return invalidWrite("Company not found", 404);
    }
    const company = await updateMigratedRow("companies", apiId, rowData);
    return NextResponse.json({ success: true, company });
  });
}
