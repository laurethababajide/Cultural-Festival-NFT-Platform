 
(define-non-fungible-token festival-nft uint)
(define-data-var token-id-counter uint u0)
(define-data-var mint-fee uint u1000)
(define-data-var authority-contract (optional principal) none)
(define-data-var max-nfts uint u10000)

(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-HASH u101)
(define-constant ERR-INVALID-TITLE u102)
(define-constant ERR-INVALID-DESC u103)
(define-constant ERR-NFT-ALREADY-EXISTS u104)
(define-constant ERR-NFT-NOT-FOUND u105)
(define-constant ERR-INVALID-FESTIVAL-ID u106)
(define-constant ERR-INVALID-MINT-FEE u107)
(define-constant ERR-MAX-NFTS-EXCEEDED u108)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u109)
(define-constant ERR-INVALID-UPDATE-PARAM u110)

(define-map nft-metadata
  uint
  {
    artifact-hash: (buff 32),
    title: (string-ascii 256),
    description: (string-ascii 512),
    festival-id: uint,
    creator: principal,
    timestamp: uint,
    is-active: bool
  }
)

(define-map nft-by-hash
  (buff 32)
  uint
)

(define-map nft-transfers
  uint
  {
    from: principal,
    to: principal,
    timestamp: uint
  }
)

(define-read-only (get-nft (id uint))
  (map-get? nft-metadata id)
)

(define-read-only (get-nft-by-hash (hash (buff 32)))
  (map-get? nft-by-hash hash)
)

(define-read-only (get-transfer-history (id uint))
  (map-get? nft-transfers id)
)

(define-read-only (get-token-count)
  (ok (var-get token-id-counter))
)

(define-read-only (is-nft-registered (hash (buff 32)))
  (is-some (map-get? nft-by-hash hash))
)

(define-private (validate-hash (hash (buff 32)))
  (if (is-eq (len hash) u32)
      (ok true)
      (err ERR-INVALID-HASH))
)

(define-private (validate-title (title (string-ascii 256)))
  (if (and (> (len title) u0) (<= (len title) u256))
      (ok true)
      (err ERR-INVALID-TITLE))
)

(define-private (validate-description (desc (string-ascii 512)))
  (if (<= (len desc) u512)
      (ok true)
      (err ERR-INVALID-DESC))
)

(define-private (validate-festival-id (id uint))
  (if (> id u0)
      (ok true)
      (err ERR-INVALID-FESTIVAL-ID))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-mint-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-MINT-FEE))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set mint-fee new-fee)
    (ok true)
  )
)

(define-public (mint (artifact-hash (buff 32)) (title (string-ascii 256)) (description (string-ascii 512)) (festival-id uint))
  (let (
        (new-token-id (var-get token-id-counter))
        (max-nfts (var-get max-nfts))
        (authority (var-get authority-contract))
      )
    (asserts! (< new-token-id max-nfts) (err ERR-MAX-NFTS-EXCEEDED))
    (try! (validate-hash artifact-hash))
    (try! (validate-title title))
    (try! (validate-description description))
    (try! (validate-festival-id festival-id))
    (asserts! (is-none (map-get? nft-by-hash artifact-hash)) (err ERR-NFT-ALREADY-EXISTS))
    (asserts! (is-some authority) (err ERR-AUTHORITY-NOT-VERIFIED))
    (try! (stx-transfer? (var-get mint-fee) tx-sender (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
    (try! (nft-mint? festival-nft new-token-id tx-sender))
    (map-set nft-metadata new-token-id
      {
        artifact-hash: artifact-hash,
        title: title,
        description: description,
        festival-id: festival-id,
        creator: tx-sender,
        timestamp: block-height,
        is-active: true
      }
    )
    (map-set nft-by-hash artifact-hash new-token-id)
    (var-set token-id-counter (+ new-token-id u1))
    (print { event: "nft-minted", id: new-token-id })
    (ok new-token-id)
  )
)

(define-public (transfer (id uint) (recipient principal))
  (let ((nft (map-get? nft-metadata id)))
    (match nft
      metadata
      (begin
        (asserts! (is-eq (get creator metadata) tx-sender) (err ERR-NOT-AUTHORIZED))
        (asserts! (get is-active metadata) (err ERR-NFT-NOT-FOUND))
        (try! (validate-principal recipient))
        (try! (nft-transfer? festival-nft id tx-sender recipient))
        (map-set nft-transfers id
          { from: tx-sender, to: recipient, timestamp: block-height }
        )
        (print { event: "nft-transferred", id: id, to: recipient })
        (ok true)
      )
      (err ERR-NFT-NOT-FOUND)
    )
  )
)

(define-public (deactivate-nft (id uint))
  (let ((nft (map-get? nft-metadata id)))
    (match nft
      metadata
      (begin
        (asserts! (is-eq (get creator metadata) tx-sender) (err ERR-NOT-AUTHORIZED))
        (asserts! (get is-active metadata) (err ERR-NFT-NOT-FOUND))
        (map-set nft-metadata id
          {
            artifact-hash: (get artifact-hash metadata),
            title: (get title metadata),
            description: (get description metadata),
            festival-id: (get festival-id metadata),
            creator: (get creator metadata),
            timestamp: (get timestamp metadata),
            is-active: false
          }
        )
        (print { event: "nft-deactivated", id: id })
        (ok true)
      )
      (err ERR-NFT-NOT-FOUND)
    )
  )
)