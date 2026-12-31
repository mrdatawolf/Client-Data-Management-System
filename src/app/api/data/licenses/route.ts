import { NextRequest, NextResponse } from "next/server";
import { readMigratedDataset } from "@/lib/data/silver-datasets";

/**
 * @swagger
 * /api/data/licenses:
 *   get:
 *     tags: [Data]
 *     summary: Active software products and licenses for a client
 *     parameters:
 *       - in: query
 *         name: client
 *         required: true
 *         schema: { type: string, example: GLC }
 *         description: Client abbreviation
 *     responses:
 *       200:
 *         description: Licenses (Client, Vendor, Product, License, Quantity, Note 1, Note 2, Note 3)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 data:
 *                   type: array
 *                   items: { type: object }
 *                 count: { type: integer }
 *       400: { description: Missing client }
 *       401: { description: Not authenticated }
 *       500: { description: The data API request failed }
 */
export async function GET(request: NextRequest) {
  const client = request.nextUrl.searchParams.get("client");
  if (!client) {
    return NextResponse.json({ error: "Client parameter required" }, { status: 400 });
  }
  try {
    const data = await readMigratedDataset("licenses", client);
    return NextResponse.json({ data, count: data.length });
  } catch (error) {
    console.error("Error loading licenses:", error);
    return NextResponse.json(
      { error: "Failed to load licenses", detail: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
