import { NextRequest, NextResponse } from "next/server";
import { dataErrorResponse } from "@/lib/data/api-client";
import { readPhoneList } from "@/lib/data/phone-list";

/**
 * @swagger
 * /api/data/phone-list:
 *   get:
 *     tags: [Data]
 *     summary: Phone-system user list for a client
 *     description: Reads the latest imported users and call queues from the data API.
 *     parameters:
 *       - in: query
 *         name: client
 *         required: true
 *         schema: { type: string, example: GLC }
 *         description: Client abbreviation (letters, digits, `_` and `-` only)
 *     responses:
 *       200:
 *         description: Phone list, or `{ available false }` when no list has been imported
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 available: { type: boolean }
 *                 users:
 *                   type: array
 *                   description: Users sheet (Name, Extension, Direct Number (DID), Mobile Phone, Email, Department, Job Title, Site, Status)
 *                   items: { type: object, additionalProperties: { type: string } }
 *                 callQueues:
 *                   type: array
 *                   description: Call Queues sheet, keyed by its header row
 *                   items: { type: object, additionalProperties: { type: string } }
 *       400: { description: Missing or invalid client }
 *       401: { description: Not authenticated }
 *       503: { description: Phone data service unavailable }
 */
export async function GET(request: NextRequest) {
  const clients = request.nextUrl.searchParams.getAll("client");
  const headers = { "Cache-Control": "no-store" };
  if (!clients.length || (clients.length === 1 && !clients[0])) {
    return NextResponse.json({ error: "Client parameter required" }, { status: 400, headers });
  }
  if (clients.length !== 1 || !/^[A-Za-z0-9_-]+$/.test(clients[0])) {
    return NextResponse.json({ error: "Invalid client" }, { status: 400, headers });
  }
  try {
    return NextResponse.json(await readPhoneList(clients[0]), { headers });
  } catch (error) {
    return dataErrorResponse(error);
  }
}
