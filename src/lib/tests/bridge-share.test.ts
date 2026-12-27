import { describe, expect, it } from "vitest";
import { auctionResult, createAuction, makeCall } from "../bridge/auction";
import { Seat } from "../bridge/cards";
import { createBoard } from "../bridge/deal";
import { playedCards } from "../bridge/play";
import { decodeBoard, encodeBoard, type BoardRecord } from "../bridge/share";
import { playOut, runAuction, seededRandom } from "./bridge-helpers";

describe("shareable board codes", () => {
  it("round trips complete boards", () => {
    const random = seededRandom(31337);
    let longest = 0;

    for (let boardNumber = 1; boardNumber <= 40; boardNumber += 1) {
      const board = createBoard(boardNumber, random);
      const auction = runAuction(board.hands, board.dealer);
      const contract = auctionResult(auction);
      const record: BoardRecord = {
        boardNumber,
        dealer: board.dealer,
        vulnerability: board.vulnerability,
        hands: board.hands,
        auction,
        trace: contract
          ? playedCards(playOut(contract, board.hands, random))
          : [],
      };

      const code = encodeBoard(record);
      expect(decodeBoard(code)).toEqual(record);

      // Codes have to stay short enough to paste around.
      expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
      longest = Math.max(longest, code.length);
    }

    expect(longest).toBeLessThan(120);
  });

  it("round trips a passed out board", () => {
    const board = createBoard(7, seededRandom(5));
    let auction = createAuction(board.dealer);
    for (let i = 0; i < 4; i += 1)
      auction = makeCall(auction, { kind: "pass" });

    const record: BoardRecord = {
      boardNumber: 7,
      dealer: board.dealer,
      vulnerability: board.vulnerability,
      hands: board.hands,
      auction,
      trace: [],
    };
    expect(decodeBoard(encodeBoard(record))).toEqual(record);
  });

  it("round trips a doubled contract", () => {
    const board = createBoard(2, seededRandom(11));
    let auction = createAuction(Seat.North);
    auction = makeCall(auction, { kind: "bid", level: 4, strain: 0 });
    auction = makeCall(auction, { kind: "double" });
    auction = makeCall(auction, { kind: "redouble" });
    auction = makeCall(auction, { kind: "pass" });
    auction = makeCall(auction, { kind: "pass" });
    auction = makeCall(auction, { kind: "pass" });

    const record: BoardRecord = {
      boardNumber: 2,
      dealer: Seat.North,
      vulnerability: board.vulnerability,
      hands: board.hands,
      auction,
      trace: [],
    };
    const decoded = decodeBoard(encodeBoard(record));
    expect(decoded).toEqual(record);
    expect(auctionResult(decoded.auction)!.doubled).toBe("redoubled");
  });

  it("rejects codes it cannot trust", () => {
    expect(() => decodeBoard("")).toThrow();
    expect(() => decodeBoard("AAAA")).toThrow();
    // A valid code with a byte knocked out must not decode to a plausible board.
    const board = createBoard(1, seededRandom(2));
    const auction = runAuction(board.hands, board.dealer);
    const code = encodeBoard({
      boardNumber: 1,
      dealer: board.dealer,
      vulnerability: board.vulnerability,
      hands: board.hands,
      auction,
      trace: [],
    });
    expect(() => decodeBoard(code.slice(0, 6))).toThrow();
  });
});
