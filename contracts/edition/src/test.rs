extern crate std;

use super::*;
use soroban_sdk::{testutils::storage::Instance as _, vec, Address};

/// The published example: a three-cell "I" and a separate dot on a 3 by 3 grid.
const I: u64 = (1 << 0) | (1 << 3) | (1 << 6);
const DOT: u64 = 1 << 8;
/// Passes the top two cells of the I, and the dot.
const FIRST: u64 = (1 << 0) | (1 << 3) | DOT;
/// Passes the bottom cell of the I, and the dot.
const SECOND: u64 = (1 << 6) | DOT;
const ALL_OPEN: u64 = 0x1ff;

fn mark(env: &Env, name: &str, cells: u64) -> Mark {
    Mark {
        name: String::from_str(env, name),
        cells,
    }
}

fn i_and_dot(env: &Env) -> Vec<Mark> {
    vec![env, mark(env, "I", I), mark(env, "dot", DOT)]
}

fn publish(env: &Env, stencils: &[u64]) -> Address {
    let mut holes = Vec::new(env);
    holes.extend_from_slice(stencils);
    env.register(Edition, (3_u32, 3_u32, i_and_dot(env), holes))
}

fn read(env: &Env, id: &Address) -> Record {
    EditionClient::new(env, id).edition()
}

#[test]
fn the_i_is_first_gone_on_sheet_three() {
    let env = Env::default();
    let record = read(&env, &publish(&env, &[FIRST, SECOND]));

    let top_two = (1 << 0) | (1 << 3);
    assert_eq!(
        record.sheets,
        vec![
            &env,
            vec![&env, I, DOT],
            vec![&env, top_two, DOT],
            vec![&env, 0, DOT],
        ]
    );
    assert_eq!(record.first_gone, vec![&env, 3, 0]);
}

#[test]
fn stencilling_the_original_instead_would_bring_a_cell_back() {
    let env = Env::default();
    let record = read(&env, &publish(&env, &[FIRST, SECOND]));

    let wrong = I & SECOND;
    assert_ne!(wrong, 0);
    assert_eq!(record.sheets.get_unchecked(2).get_unchecked(0), 0);
}

#[test]
fn with_an_open_last_stencil_two_cells_of_the_i_remain() {
    let env = Env::default();
    let record = read(&env, &publish(&env, &[FIRST, ALL_OPEN]));

    let last = record.sheets.get_unchecked(2).get_unchecked(0);
    assert_eq!(last.count_ones(), 2);
    assert_eq!(record.first_gone, vec![&env, 0, 0]);
}

#[test]
fn a_full_grid_and_the_longest_pad_fit() {
    let env = Env::default();
    let marks = vec![&env, mark(&env, "all", u64::MAX)];
    let stencils = vec![&env, u64::MAX, u64::MAX, u64::MAX, u64::MAX, 0];
    let id = env.register(Edition, (8_u32, 8_u32, marks, stencils));

    let record = read(&env, &id);
    assert_eq!(record.sheets.len(), 6);
    assert_eq!(record.first_gone, vec![&env, 6]);
}

#[test]
fn the_edition_is_kept_as_long_as_the_network_allows() {
    let env = Env::default();
    let id = publish(&env, &[FIRST, SECOND]);

    let ttl = env.as_contract(&id, || env.storage().instance().get_ttl());
    assert_eq!(ttl, env.as_contract(&id, || env.storage().max_ttl()));
}

fn refused(build: impl FnOnce(&Env) -> (u32, u32, Vec<Mark>, Vec<u64>), error: Error) {
    let env = Env::default();
    let args = build(&env);
    let outcome =
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| env.register(Edition, args)));
    let message = outcome
        .err()
        .and_then(|panic| panic.downcast_ref::<std::string::String>().cloned())
        .expect("the deployment should be refused");
    let code = std::format!("Error(Contract, #{})", error as u32);
    assert!(message.contains(&code), "expected {error:?} in: {message}");
}

#[test]
fn input_that_is_not_a_pad_is_refused() {
    let open = |env: &Env| vec![env, ALL_OPEN];

    refused(|env| (9, 3, i_and_dot(env), open(env)), Error::GridSize);
    refused(|env| (3, 3, vec![env], open(env)), Error::MarkCount);
    refused(|env| (3, 3, i_and_dot(env), vec![env]), Error::StencilCount);
    refused(
        |env| (3, 3, i_and_dot(env), vec![env, 0, 0, 0, 0, 0, 0]),
        Error::StencilCount,
    );
    refused(
        |env| (3, 3, vec![env, mark(env, "", I)], open(env)),
        Error::MarkName,
    );
    refused(
        |env| (3, 3, vec![env, mark(env, "I", 0)], open(env)),
        Error::EmptyMark,
    );
    refused(
        |env| {
            let twice = vec![env, mark(env, "I", I), mark(env, "too", 1)];
            (3, 3, twice, open(env))
        },
        Error::OverlappingMarks,
    );
    refused(
        |env| (3, 3, vec![env, mark(env, "I", 1 << 9)], open(env)),
        Error::OutsideGrid,
    );
    refused(
        |env| (3, 3, i_and_dot(env), vec![env, 1 << 9]),
        Error::OutsideGrid,
    );
}
