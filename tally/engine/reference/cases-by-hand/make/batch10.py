# 19.2 observed and expected heterozygosity (hierfstat, pegas) and rarefied allelic richness (hierfstat).
import random
from refkit import *
SC = 'batch10.py'
def geno(pops, loci, alleles, seed, miss=0.0):
    """rows: individuals; each locus a pair of allele labels (1..alleles), with allele frequencies that differ between populations"""
    rnd = random.Random(seed); G, P = [], []
    for name, n in pops:
        freqs = [[rnd.random() + 0.2 for _ in range(alleles)] for _ in range(loci)]
        for _ in range(n):
            row = []
            for l in range(loci):
                if rnd.random() < miss: row.append(None); continue
                a, b = rnd.choices(range(1, alleles + 1), weights=freqs[l], k=2); row.append([a, b])
            G.append(row); P.append(name)
    return G, P
c192 = []
# allelic richness: several alleles a locus
for tag, (G, P) in [('three.populations', geno([('north', 12), ('south', 9), ('west', 15)], 4, 5, 211)), ('missing.genotypes', geno([('a', 10), ('b', 7)], 5, 4, 212, miss=0.12)), ('small.samples', geno([('x', 3), ('y', 4), ('z', 3)], 3, 6, 213))]:
    pops = sorted(set(P), key=P.index)
    codes = [[None if c is None else c[0] * 10 + c[1] for c in row] for row in G]
    o = r('''suppressPackageStartupMessages(library(hierfstat)); d <- data.frame(pop = as.integer(factor(pop, levels = unique(pop))), as.data.frame(codes)); a <- allelic.richness(d, diploid = TRUE)
out <- list(g = a$min.all, ar = unname(as.matrix(a$Ar)))''', pop=P, codes=codes)
    exp = {'gene copies drawn': o['g']}; read = {'gene copies drawn': 'g'}
    ar = o['ar'] if isinstance(o['ar'][0], list) else [o['ar']]
    for l in range(len(G[0])):
        for j, pn in enumerate(pops):
            exp['richness, locus %d, %s' % (l + 1, pn)] = ar[l][j]; read['richness, locus %d, %s' % (l + 1, pn)] = 'perPopulation.%d.richness.%d' % (j, l)
    c192.append(case('allelic.richness.' + tag, 'allelic richness rarefied to the smallest sample of gene copies (El Mousadik and Petit 1996), each locus and population', {'genotypes (two alleles a locus; null = not typed)': G, 'population': P}, 'R', 'R, hierfstat', rver('hierfstat'),
        'hierfstat::allelic.richness(data, diploid = TRUE)$Ar', exp, 'allelic_richness', [{'genotypes': G, 'population': P}, {}], read, tolerance=tol(1e-9, 1e-12), script=SC))
# heterozygosity: biallelic loci, copies of one allele (0, 1, 2)
def biallelic(pops, loci, seed):
    rnd = random.Random(seed); G, P = [], []
    for name, n in pops:
        f = [0.15 + 0.7 * rnd.random() for _ in range(loci)]
        for _ in range(n): G.append([(1 if rnd.random() < f[l] else 0) + (1 if rnd.random() < f[l] else 0) for l in range(loci)]); P.append(name)
    return G, P
for tag, (G, P) in [('two.populations', biallelic([('p', 14), ('q', 11)], 5, 221)), ('three.small.populations', biallelic([('a', 5), ('b', 4), ('c', 6)], 4, 222))]:
    pops = sorted(set(P), key=P.index)
    o = r('''suppressPackageStartupMessages({library(hierfstat); library(pegas)}); if (!is.matrix(G)) G <- do.call(rbind, G); codes <- matrix(c(11, 12, 22)[G + 1], nrow(G)); pf <- factor(pop, levels = unique(pop))
b <- basic.stats(data.frame(pop = as.integer(pf), as.data.frame(codes)), diploid = TRUE, digits = 14)
hu <- sapply(levels(pf), function(p) sapply(seq_len(ncol(G)), function(l) { g <- G[pf == p, l]; heterozygosity(factor(c(rep("A", sum(g)), rep("B", sum(2 - g))))) }))
out <- list(Ho = unname(as.matrix(b$Ho)), Hs = unname(as.matrix(b$Hs)), Hu = unname(hu))''', G=G, pop=P)
    exp, read = {}, {}
    for l in range(len(G[0])):
        for j, pn in enumerate(pops):
            for nm, key, path in (('observed heterozygosity', 'Ho', 'Ho'), ('gene diversity (Nei and Chesser)', 'Hs', 'HsNeiChesser'), ('expected heterozygosity, unbiased (Nei and Roychoudhury)', 'Hu', 'HeUnbiased')):
                v = o[key][l][j]
                if isinstance(v, (int, float)): exp['%s, locus %d, %s' % (nm, l + 1, pn)] = v; read['%s, locus %d, %s' % (nm, l + 1, pn)] = 'perPopulation.%d.%s.%d' % (j, path, l)
    c192.append(case('heterozygosity.' + tag, 'observed heterozygosity and gene diversity of each locus and population (hierfstat), and the unbiased expected heterozygosity (pegas)', {'copies of one allele (0, 1, 2)': G, 'population': P}, 'R', 'R, hierfstat, pegas', rver('hierfstat', 'pegas'),
        'hierfstat::basic.stats(data, diploid = TRUE, digits = 14): Ho, Hs; pegas::heterozygosity(alleles of one locus in one population)', exp, 'heterozygosity', [{'genotypes': G, 'population': P}, {}], read, tolerance=tol(1e-9, 1e-12), script=SC))
if __name__ == '__main__':
    write('19.2', 'Observed and expected heterozygosity, allelic richness', c192)
