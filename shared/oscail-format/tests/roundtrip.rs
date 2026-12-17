use oscail_format::{Project, FORMAT_VERSION};
use std::fs;

#[test]
fn write_then_read_matches() {
    let dir = std::env::temp_dir().join(format!("oscail-roundtrip-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    let genome = dir.join("genome.fa");
    fs::write(&genome, b">chr1\nACGTACGTACGT\n").unwrap();

    let mut p = Project::new("Bmori knockout");
    p.add_file("folio", "manuscript", "folio/manuscript.json", "application/json", br#"{"title":"Draft"}"#.to_vec()).unwrap();
    p.add_file("plate", "fig1", "plate/fig1.svg", "image/svg+xml", b"<svg/>".to_vec()).unwrap();
    p.add_file("plate", "micrograph", "plate/assets/micrograph.png", "image/png", vec![0x89, b'P', b'N', b'G', 0, 1, 2, 255]).unwrap();
    p.add_file("tally", "qpcr", "tally/qpcr.csv", "text/csv", b"gene,ct\nactin,18.2\n".to_vec()).unwrap();
    p.add_external("bmori-genome", &genome, "B. mori reference genome").unwrap();
    p.add_link("manuscript", "fig1", "figure-source").unwrap();
    p.add_link("fig1", "qpcr", "plot-data").unwrap();
    p.add_link("manuscript", "bmori-genome", "reference-genome").unwrap();

    let path = dir.join("test.oscail");
    p.write(&path).unwrap();
    let back = Project::read(&path).unwrap();

    assert_eq!(back, p);
    assert_eq!(back.manifest.format_version, FORMAT_VERSION);
    assert_eq!(back.file("qpcr"), Some(&b"gene,ct\nactin,18.2\n"[..]));
    assert!(back.verify_external("bmori-genome").unwrap());

    // A changed genome no longer matches its recorded checksum.
    fs::write(&genome, b">chr1\nTTTT\n").unwrap();
    assert!(!back.verify_external("bmori-genome").unwrap());

    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn rejects_link_to_unknown_file() {
    let mut p = Project::new("x");
    p.add_file("folio", "doc", "folio/doc.json", "application/json", b"{}".to_vec()).unwrap();
    assert!(p.add_link("doc", "missing", "figure-source").is_err());
}
