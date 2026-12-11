// HANYA UNTUK E2E: bank soal dari teks BUATAN (huruf acak tanpa makna, bukan Al-Qur'an), lewat importer asli.
import { buildQuestions, toSql } from '../../../tools/questionImport.ts';
import { fakeCorpus } from '../../server/tests/fakeCorpus.ts';

const files = fakeCorpus();
process.stdout.write(toSql(buildQuestions(files.display, files.plain)));
