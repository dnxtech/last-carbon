//! Last Carbon: a digital tear-off pad whose sheets are computed on chain.
//!
//! A drawing is a small grid holding one to four named marks. Each later sheet
//! copies only the ink that survived on the sheet before it, through that step's
//! stencil. The constructor computes every sheet once and stores the drawing, the
//! stencils, the sheets and the first sheet on which each mark is gone, so one read
//! shows the whole edition. Nothing can change it afterwards.
//!
//! Cells are bits of a `u64`: bit `row * width + column`.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, symbol_short, Env,
    String, Symbol, Vec,
};

#[cfg(test)]
mod test;

/// Longest side of the grid, so that every cell fits in one `u64`.
pub const MAX_SIDE: u32 = 8;
pub const MAX_MARKS: u32 = 4;
/// Five stencils make a pad of six sheets.
pub const MAX_STENCILS: u32 = 5;
pub const MAX_NAME_BYTES: u32 = 16;

const EDITION: Symbol = symbol_short!("edition");

/// One named piece of the drawing, such as a letter or a dot.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Mark {
    pub name: String,
    pub cells: u64,
}

/// Everything the pad is, as computed when the contract was created.
#[contracttype]
#[derive(Clone, Debug, PartialEq)]
pub struct Record {
    pub width: u32,
    pub height: u32,
    pub marks: Vec<Mark>,
    /// `stencils[n]` sits between sheet `n + 1` and sheet `n + 2`. A set bit is a
    /// hole that lets ink through.
    pub stencils: Vec<u64>,
    /// `sheets[n][m]` is the ink of mark `m` on sheet `n + 1`. Sheet 1 is the drawing.
    pub sheets: Vec<Vec<u64>>,
    /// `first_gone[m]` is the number of the first sheet with no ink left from mark
    /// `m`, or 0 if it survives to the last sheet.
    pub first_gone: Vec<u32>,
}

#[contracterror]
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Error {
    GridSize = 1,
    MarkCount = 2,
    StencilCount = 3,
    MarkName = 4,
    EmptyMark = 5,
    OverlappingMarks = 6,
    OutsideGrid = 7,
}

#[contract]
pub struct Edition;

#[contractimpl]
impl Edition {
    pub fn __constructor(env: Env, width: u32, height: u32, marks: Vec<Mark>, stencils: Vec<u64>) {
        check(&env, width, height, &marks, &stencils);
        let record = print_pad(&env, width, height, marks, stencils);

        let storage = env.storage().instance();
        storage.set(&EDITION, &record);
        // Keep the edition and its code on the ledger for as long as the network allows.
        let max = env.storage().max_ttl();
        storage.extend_ttl(max, max);
    }

    /// The whole edition in one read.
    pub fn edition(env: Env) -> Record {
        env.storage()
            .instance()
            .get(&EDITION)
            .expect("set by the constructor")
    }
}

/// Stops the deployment unless the input describes a pad.
fn check(env: &Env, width: u32, height: u32, marks: &Vec<Mark>, stencils: &Vec<u64>) {
    let fail = |error: Error| panic_with_error!(env, error);
    if !(1..=MAX_SIDE).contains(&width) || !(1..=MAX_SIDE).contains(&height) {
        fail(Error::GridSize);
    }
    if !(1..=MAX_MARKS).contains(&marks.len()) {
        fail(Error::MarkCount);
    }
    if !(1..=MAX_STENCILS).contains(&stencils.len()) {
        fail(Error::StencilCount);
    }

    let grid = u64::MAX >> (64 - width * height);
    let mut drawn = 0;
    for mark in marks.iter() {
        if !(1..=MAX_NAME_BYTES).contains(&mark.name.len()) {
            fail(Error::MarkName);
        }
        if mark.cells == 0 {
            fail(Error::EmptyMark);
        }
        if mark.cells & drawn != 0 {
            fail(Error::OverlappingMarks);
        }
        drawn |= mark.cells;
    }
    if (drawn | stencils.iter().fold(0, |all, holes| all | holes)) & !grid != 0 {
        fail(Error::OutsideGrid);
    }
}

/// Computes every sheet from the one before it, never from the drawing.
fn print_pad(env: &Env, width: u32, height: u32, marks: Vec<Mark>, stencils: Vec<u64>) -> Record {
    let mut sheet: Vec<u64> = Vec::new(env);
    for mark in marks.iter() {
        sheet.push_back(mark.cells);
    }
    let mut sheets = Vec::new(env);
    sheets.push_back(sheet.clone());
    for holes in stencils.iter() {
        let mut next = Vec::new(env);
        for ink in sheet.iter() {
            next.push_back(ink & holes);
        }
        sheets.push_back(next.clone());
        sheet = next;
    }

    let mut first_gone = Vec::new(env);
    for mark in 0..marks.len() {
        let gone = (1..=sheets.len())
            .find(|number| sheets.get_unchecked(number - 1).get_unchecked(mark) == 0)
            .unwrap_or(0);
        first_gone.push_back(gone);
    }

    Record {
        width,
        height,
        marks,
        stencils,
        sheets,
        first_gone,
    }
}
