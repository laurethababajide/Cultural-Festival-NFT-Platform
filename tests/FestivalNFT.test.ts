 import { describe, it, expect, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_HASH = 101;
const ERR_INVALID_TITLE = 102;
const ERR_INVALID_DESC = 103;
const ERR_NFT_ALREADY_EXISTS = 104;
const ERR_NFT_NOT_FOUND = 105;
const ERR_INVALID_FESTIVAL_ID = 106;
const ERR_INVALID_MINT_FEE = 107;
const ERR_MAX_NFTS_EXCEEDED = 108;
const ERR_AUTHORITY_NOT_VERIFIED = 109;

interface NFT {
  artifactHash: Buffer;
  title: string;
  description: string;
  festivalId: number;
  creator: string;
  timestamp: number;
  isActive: boolean;
}

interface Transfer {
  from: string;
  to: string;
  timestamp: number;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class FestivalNFTMock {
  state: {
    tokenIdCounter: number;
    mintFee: number;
    authorityContract: string | null;
    maxNfts: number;
    nfts: Map<number, NFT>;
    nftByHash: Map<string, number>;
    transfers: Map<number, Transfer>;
  } = {
    tokenIdCounter: 0,
    mintFee: 1000,
    authorityContract: null,
    maxNfts: 10000,
    nfts: new Map(),
    nftByHash: new Map(),
    transfers: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  authorities: Set<string> = new Set(["ST1TEST"]);
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      tokenIdCounter: 0,
      mintFee: 1000,
      authorityContract: null,
      maxNfts: 10000,
      nfts: new Map(),
      nftByHash: new Map(),
      transfers: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.authorities = new Set(["ST1TEST"]);
    this.stxTransfers = [];
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMintFee(newFee: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (newFee < 0) return { ok: false, value: false };
    this.state.mintFee = newFee;
    return { ok: true, value: true };
  }

  mint(artifactHash: Buffer, title: string, description: string, festivalId: number): Result<number> {
    if (this.state.tokenIdCounter >= this.state.maxNfts) return { ok: false, value: ERR_MAX_NFTS_EXCEEDED };
    if (artifactHash.length !== 32) return { ok: false, value: ERR_INVALID_HASH };
    if (!title || title.length > 256) return { ok: false, value: ERR_INVALID_TITLE };
    if (description.length > 512) return { ok: false, value: ERR_INVALID_DESC };
    if (festivalId <= 0) return { ok: false, value: ERR_INVALID_FESTIVAL_ID };
    if (this.state.nftByHash.has(artifactHash.toString("hex"))) return { ok: false, value: ERR_NFT_ALREADY_EXISTS };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    if (!this.authorities.has(this.caller)) return { ok: false, value: ERR_NOT_AUTHORIZED };

    this.stxTransfers.push({ amount: this.state.mintFee, from: this.caller, to: this.state.authorityContract });
    const id = this.state.tokenIdCounter;
    const nft: NFT = {
      artifactHash,
      title,
      description,
      festivalId,
      creator: this.caller,
      timestamp: this.blockHeight,
      isActive: true,
    };
    this.state.nfts.set(id, nft);
    this.state.nftByHash.set(artifactHash.toString("hex"), id);
    this.state.tokenIdCounter++;
    return { ok: true, value: id };
  }

  transfer(id: number, recipient: string): Result<boolean> {
    const nft = this.state.nfts.get(id);
    if (!nft || !nft.isActive) return { ok: false, value: ERR_NFT_NOT_FOUND };
    if (nft.creator !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (recipient === "SP000000000000000000002Q6VF78") return { ok: false, value: ERR_NOT_AUTHORIZED };

    this.state.transfers.set(id, { from: this.caller, to: recipient, timestamp: this.blockHeight });
    return { ok: true, value: true };
  }

  deactivateNft(id: number): Result<boolean> {
    const nft = this.state.nfts.get(id);
    if (!nft || !nft.isActive) return { ok: false, value: ERR_NFT_NOT_FOUND };
    if (nft.creator !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };

    this.state.nfts.set(id, { ...nft, isActive: false });
    return { ok: true, value: true };
  }

  getNft(id: number): NFT | null {
    return this.state.nfts.get(id) || null;
  }

  getTokenCount(): Result<number> {
    return { ok: true, value: this.state.tokenIdCounter };
  }

  isNftRegistered(hash: Buffer): Result<boolean> {
    return { ok: true, value: this.state.nftByHash.has(hash.toString("hex")) };
  }
}

describe("FestivalNFT", () => {
  let contract: FestivalNFTMock;

  beforeEach(() => {
    contract = new FestivalNFTMock();
    contract.reset();
  });

  it("mints an NFT successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32, 1);
    const result = contract.mint(hash, "Diwali Lantern", "Virtual light-up", 1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const nft = contract.getNft(0);
    expect(nft?.title).toBe("Diwali Lantern");
    expect(nft?.description).toBe("Virtual light-up");
    expect(nft?.festivalId).toBe(1);
    expect(nft?.creator).toBe("ST1TEST");
    expect(nft?.isActive).toBe(true);
    expect(contract.stxTransfers).toEqual([{ amount: 1000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects duplicate NFT hash", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32, 1);
    contract.mint(hash, "Diwali Lantern", "Virtual light-up", 1);
    const result = contract.mint(hash, "Carnival Mask", "Festive mask", 2);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NFT_ALREADY_EXISTS);
  });

  it("rejects non-authorized caller", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.caller = "ST3FAKE";
    contract.authorities = new Set();
    const hash = Buffer.alloc(32, 1);
    const result = contract.mint(hash, "Diwali Lantern", "Virtual light-up", 1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects invalid hash", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(31, 1);
    const result = contract.mint(hash, "Diwali Lantern", "Virtual light-up", 1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_HASH);
  });

  it("rejects invalid title", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32, 1);
    const result = contract.mint(hash, "", "Virtual light-up", 1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_TITLE);
  });

  it("rejects invalid festival ID", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32, 1);
    const result = contract.mint(hash, "Diwali Lantern", "Virtual light-up", 0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_FESTIVAL_ID);
  });

  it("transfers an NFT successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32, 1);
    contract.mint(hash, "Diwali Lantern", "Virtual light-up", 1);
    const result = contract.transfer(0, "ST3TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const transfer = contract.state.transfers.get(0);
    expect(transfer?.to).toBe("ST3TEST");
    expect(transfer?.from).toBe("ST1TEST");
  });

  it("rejects transfer by non-creator", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32, 1);
    contract.mint(hash, "Diwali Lantern", "Virtual light-up", 1);
    contract.caller = "ST3FAKE";
    const result = contract.transfer(0, "ST4TEST");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("deactivates an NFT successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32, 1);
    contract.mint(hash, "Diwali Lantern", "Virtual light-up", 1);
    const result = contract.deactivateNft(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const nft = contract.getNft(0);
    expect(nft?.isActive).toBe(false);
  });

  it("rejects deactivation by non-creator", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32, 1);
    contract.mint(hash, "Diwali Lantern", "Virtual light-up", 1);
    contract.caller = "ST3FAKE";
    const result = contract.deactivateNft(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("sets mint fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setMintFee(2000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.mintFee).toBe(2000);
  });

  it("returns correct token count", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash1 = Buffer.alloc(32, 1);
    const hash2 = Buffer.alloc(32, 2);
    contract.mint(hash1, "Diwali Lantern", "Virtual light-up", 1);
    contract.mint(hash2, "Carnival Mask", "Festive mask", 2);
    const result = contract.getTokenCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("checks NFT existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    const hash = Buffer.alloc(32, 1);
    contract.mint(hash, "Diwali Lantern", "Virtual light-up", 1);
    const result = contract.isNftRegistered(hash);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const hash2 = Buffer.alloc(32, 2);
    const result2 = contract.isNftRegistered(hash2);
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });
});