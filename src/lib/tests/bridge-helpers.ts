import {
  createAuction,
  isAuctionComplete,
  makeCall,
  seatToCall,
  type Auction,
  type Contract,
} from "../bridge/auction";
import { suggestCall } from "../bridge/bidding";
import type { Seat } from "../bridge/cards";
import type { Hands } from "../bridge/deal";
import {
  createPlayState,
  isPlayComplete,
  legalPlays,
  playCard,
  type PlayState,
} from "../bridge/play";

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Bids a whole board with the engine sitting in all four seats. */
export function runAuction(
  hands: Hands,
  dealer: Seat,
  auction = createAuction(dealer),
): Auction {
  for (let i = 0; i < 60 && !isAuctionComplete(auction); i += 1) {
    const seat = seatToCall(auction);
    auction = makeCall(auction, suggestCall(hands[seat], auction, seat).call);
  }
  return auction;
}

/** Plays a board out with random legal cards. */
export function playOut(
  contract: Contract,
  hands: Hands,
  random: () => number,
): PlayState {
  let state = createPlayState(contract, hands);
  while (!isPlayComplete(state)) {
    const options = legalPlays(state);
    state = playCard(state, options[Math.floor(random() * options.length)]);
  }
  return state;
}
