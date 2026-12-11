-- Importazione delle richieste dal foglio "Prospetto Ferie 2026" (scheda Richiesta Ferie): 100 richieste.
--
-- Prima esegui supabase/permessi_ferie.sql. Questo file si può eseguire più volte:
-- una richiesta già presente (stessa persona, tipo, date e ora di inizio) viene saltata.
--
-- Collegamento fra i nomi del foglio e gli utenti del portale: la tabella
-- "collegamenti" qui sotto. Il confronto è sul nome completo del profilo
-- (nome_completo, o nome se manca), senza maiuscole e spazi in più.
-- Corrado non ha un utente nel portale: le sue righe restano fuori.
-- Le richieste approvate nel foglio restano approvate; le altre sono "in attesa".

begin;

-- Il trigger annota chi approva: per l'importazione dal SQL Editor si
-- sospende e si riattiva subito dopo.
alter table public.richieste_assenza disable trigger richieste_assenza_before_write;

create temporary table collegamenti (nome_foglio text primary key, nome_portale text) on commit drop;
insert into collegamenti values
  ('Alessandro', 'Alessandro Grazzani'),
  ('Alice', 'Alice Cuccia'),
  ('Andrea', 'Andrea Macetti'),
  ('AndreaMaria', 'Andreea Maria Dobre'),
  ('Daniel', 'Daniel Meloni'),
  ('Simona', 'Simona D''Errico'),
  ('Simone', 'Simone Gritti'),
  ('Corrado', null);

create temporary table import_ferie (
  nome text, tipo text, data_inizio date, data_fine date, ora_inizio time, ora_fine time,
  ore numeric, note text, stato text, google_event_ids text[], riga_foglio int
) on commit drop;

insert into import_ferie values
  ('Andrea', 'F', date '2026-01-02', date '2026-01-02', null, null, null, null, 'approvata', null, 3),
  ('Andrea', 'F', date '2026-01-05', date '2026-01-05', null, null, null, null, 'approvata', null, 4),
  ('Simone', 'F', date '2026-03-23', date '2026-03-23', null, null, null, null, 'approvata', null, 5),
  ('Daniel', 'PP', date '2026-01-12', date '2026-01-12', time '14:00', time '18:00', 4.0, '14 - 18', 'approvata', null, 6),
  ('Andrea', 'F', date '2026-01-19', date '2026-01-20', null, null, null, null, 'approvata', null, 7),
  ('Andrea', 'F', date '2026-06-26', date '2026-06-26', null, null, null, null, 'approvata', array['h9b849gp92be48a2d13p4fi7do@google.com']::text[], 8),
  ('Andrea', 'PP', date '2026-02-25', date '2026-02-25', null, null, 2.0, null, 'approvata', null, 9),
  ('Alessandro', 'PP', date '2026-01-22', date '2026-01-22', null, null, 1.0, '14:00 - 15:00', 'approvata', null, 10),
  ('Alessandro', 'PP', date '2026-01-23', date '2026-01-23', null, null, 2.0, '11:00 - 13:00', 'approvata', null, 11),
  ('Alessandro', 'PP', date '2026-02-23', date '2026-02-23', null, null, 2.0, '16:00 - 18:00', 'approvata', null, 12),
  ('Daniel', 'F', date '2026-04-16', date '2026-04-17', null, null, null, null, 'approvata', null, 13),
  ('Alessandro', 'PP', date '2026-03-13', date '2026-03-13', null, null, 5.0, '9:00 - 15:00', 'approvata', null, 14),
  ('Alessandro', 'F', date '2026-06-15', date '2026-06-19', null, null, null, null, 'approvata', array['3d8gnoa89ekf2un5hstjhkomac@google.com']::text[], 15),
  ('Alessandro', 'PP', date '2026-03-27', date '2026-03-27', null, null, 4.0, '09:00 - 13:00', 'approvata', null, 16),
  ('Andrea', 'F', date '2026-07-06', date '2026-07-17', null, null, null, null, 'approvata', array['b96ds4mclhlnictlimq7sl0d20@google.com']::text[], 17),
  ('Andrea', 'F', date '2026-08-31', date '2026-09-04', null, null, null, null, 'approvata', array['laado7q02vf5aarfo96788e0g4@google.com']::text[], 18),
  ('Daniel', 'F', date '2026-08-17', date '2026-08-21', null, null, null, null, 'approvata', array['v32ojumjinol2nmbejp3148134@google.com','51bhm2nim5imqn027qrr67dj3g@google.com','1k77sqjjchvti9o1pe4ma81ms4@google.com','cmel5ul1qglihkmfqi19aj97rg@google.com','cq32s82sk220f011ab5j0ts0ec@google.com']::text[], 19),
  ('Simone', 'F', date '2026-08-03', date '2026-08-07', null, null, null, null, 'approvata', array['knr9s195rkph4u2dtvalmjkssk@google.com','31v77v3602qdqa5g3bdpq02c1s@google.com','ptb70hrd7sqeh09g1h97r8mqho@google.com','pn7s6nikhsp1h5tigr2g5c9230@google.com','2sv80tr7k04put43a6mmjv86k0@google.com']::text[], 20),
  ('Alessandro', 'F', date '2026-07-27', date '2026-07-31', null, null, null, null, 'approvata', array['0e62epdbfltdmiosh7cu4si20o@google.com','8t33ibv528ka7gg5onrcmk82a0@google.com','v68rsnhkecou2gos5k7dmuku7s@google.com','ssur5n7gkmsl73d87jicls7o5s@google.com','jj6tjd8it6cjme79udbkpdsmfg@google.com']::text[], 21),
  ('Alessandro', 'F', date '2026-08-10', date '2026-08-14', null, null, null, null, 'approvata', array['cs871m79q78rpcvpib37fjlqag@google.com']::text[], 22),
  ('Alessandro', 'PM', date '2026-04-07', date '2026-04-07', null, null, 5.0, '09:00 - 15:00', 'approvata', null, 23),
  ('Daniel', 'PM', date '2026-03-18', date '2026-03-18', null, null, 4.0, '09:00 - 13:00 - Milano per ritirare Estratto Nascita', 'approvata', null, 24),
  ('Andrea', 'F', date '2026-04-14', date '2026-04-14', null, null, null, null, 'approvata', array['4so5bq1kqsc9vg98a99vjs93tg@google.com']::text[], 25),
  ('Alessandro', 'PM', date '2026-05-08', date '2026-05-08', time '09:00', time '14:00', 4.0, '09:00 - 14:00', 'approvata', array['jqom5aa1odj7avtvige54i9sj4@google.com']::text[], 26),
  ('Alessandro', 'PM', date '2026-06-03', date '2026-06-03', time '09:00', time '14:00', 4.0, '09:00 - 14:00', 'approvata', array['u49ad8mm65o260ej4b3f5o09po@google.com']::text[], 27),
  ('Daniel', 'PP', date '2026-04-15', date '2026-04-15', time '15:00', time '18:00', 3.0, '15:00 - 18:00', 'approvata', array['hpnul83jnae6rmvggrctbn5cog@google.com']::text[], 28),
  ('Alessandro', 'PM', date '2026-04-24', date '2026-04-24', time '13:00', time '15:00', 2.0, '13:00 - 15:00', 'approvata', array['0ggj7oljbjq0d5hdons9juh1fs@google.com']::text[], 29),
  ('Simone', 'F', date '2026-07-20', date '2026-07-24', null, null, null, null, 'approvata', array['qjdq6eomhh7doss4m9bqr24pfo@google.com']::text[], 30),
  ('Andrea', 'F', date '2026-05-25', date '2026-05-25', null, null, null, null, 'approvata', array['af69kq31naogsmc6f6348d0hls@google.com']::text[], 31),
  ('Alessandro', 'PP', date '2026-05-20', date '2026-05-20', time '15:00', time '18:00', 3.0, '15:00 - 18:00', 'approvata', array['r6i1j7a8tg46v21dn9enka8824@google.com']::text[], 32),
  ('Daniel', 'PM', date '2026-05-20', date '2026-05-20', time '09:00', time '11:00', 2.0, '9:00 - 11:00', 'approvata', array['lk74ol85vfs77juilgv04dn1v8@google.com']::text[], 33),
  ('Daniel', 'PM', date '2026-05-15', date '2026-05-15', time '09:00', time '13:00', 4.0, '9:00 - 13:00', 'approvata', array['36ah7ke498adku369n333g1huc@google.com']::text[], 34),
  ('Alessandro', 'PM', date '2026-06-03', date '2026-06-03', time '09:00', time '13:00', 4.0, '9:00 - 13:00 visita medica', 'approvata', array['2h6e5v87q9pnvk2l72gucpcu8k@google.com']::text[], 35),
  ('Alessandro', 'PM', date '2026-06-05', date '2026-06-05', time '09:00', time '13:00', 4.0, '9:00 - 13:00 visita medica', 'approvata', array['d6a5ce6k5fspa13nmo79cg05d4@google.com']::text[], 36),
  ('Daniel', 'PP', date '2026-05-19', date '2026-05-19', time '14:00', time '18:00', 4.0, '14:00 - 18:00 - Proposta Casa (Martedi o Giovedi- Valutare con Andrea)', 'approvata', array['euqvsfaudslcorf9qnr3mboro0@google.com']::text[], 37),
  ('Daniel', 'PM', date '2026-05-27', date '2026-05-27', time '09:00', time '11:00', 2.0, '9:00 - 11:00 visita medica', 'approvata', array['cvana27sg2oevpqbq10taktoro@google.com']::text[], 38),
  ('Daniel', 'PM', date '2026-07-01', date '2026-07-01', time '14:00', time '16:00', 2.0, '9:00 - 11:00 visita medica', 'approvata', array['8f9u8tcjob8g0urd4tprmi3jps@google.com']::text[], 39),
  ('Daniel', 'PM', date '2026-06-10', date '2026-06-10', time '13:00', time '15:00', 2.0, '13:00 - 15:00 visita medica', 'approvata', array['brplt4elb2pg9071o4732l7bfk@google.com']::text[], 40),
  ('Daniel', 'PM', date '2026-06-17', date '2026-06-17', time '12:00', time '14:00', 2.0, '12:00 - 14:00 visita medica', 'approvata', array['ag9v8opa58fnr2nm45t094kc9s@google.com']::text[], 41),
  ('Simone', 'F', date '2026-07-27', date '2026-07-27', null, null, null, null, 'approvata', array['6abij06l9cejo07csl8qo9tueg@google.com']::text[], 42),
  ('Alessandro', 'PM', date '2026-06-29', date '2026-06-29', time '09:00', time '11:00', 2.0, 'Appuntamento in banca', 'approvata', null, 43),
  ('Alessandro', 'PM', date '2026-07-03', date '2026-07-03', time '10:00', time '13:00', 3.0, 'visita medica', 'approvata', array['bfb1pr5pjnas5npnrnt24100ag@google.com']::text[], 44),
  ('Simone', 'PP', date '2026-06-26', date '2026-06-26', time '17:00', time '18:00', 1.0, 'Appuntamento', 'approvata', array['rngov6j6lt6nuhj2o9sr4t87sg@google.com']::text[], 45),
  ('Daniel', 'PM', date '2026-07-15', date '2026-07-15', time '12:30', time '14:30', 2.0, 'visita medica (Non ricordo l''orario della visita)', 'approvata', array['jhks1m1vg15akpmqebvr3lb8l4@google.com']::text[], 46),
  ('Alessandro', 'PM', date '2026-08-05', date '2026-08-05', time '09:00', time '14:00', 4.0, 'visita medica', 'approvata', array['0q3bpr5ncr0r0ah728l4jim8ic@google.com']::text[], 47),
  ('Daniel', 'PP', date '2026-08-26', date '2026-08-26', time '13:30', time '15:30', 2.0, 'visita medica', 'approvata', array['5q0p5q70ag2or8cn1ujrt1b6i0@google.com']::text[], 48),
  ('Daniel', 'PP', date '2026-09-02', date '2026-09-02', time '14:00', time '16:00', 2.0, 'visita medica', 'approvata', array['5o3u2iri0ut3qpc13tb2bfc2ds@google.com']::text[], 49),
  ('Andrea', 'PM', date '2026-08-27', date '2026-08-27', time '11:00', time '14:00', 3.0, null, 'approvata', array['8u1vmi778dgi7c70bul3vnejic@google.com']::text[], 50),
  ('AndreaMaria', 'F', date '2026-08-14', date '2026-08-19', null, null, null, null, 'approvata', array['qhfvjpds7a32en4lhv53odc6es@google.com','daqsf95evf6udutf34vdm5vtmc@google.com','r2cdu0n7oa44o1ra2jesitfask@google.com','vogri05igcbib5uo8an8a90800@google.com']::text[], 51),
  ('Andrea', 'PM', date '2026-09-07', date '2026-09-07', time '14:00', time '18:00', 4.0, null, 'approvata', array['8637e2ptp2ejc7htfnhecvnags@google.com']::text[], 52),
  ('Alessandro', 'PM', date '2026-09-11', date '2026-09-11', time '11:00', time '14:00', 2.0, null, 'approvata', array['cmth67khfdfqepv8nu6chtm6qo@google.com']::text[], 53),
  ('Alessandro', 'PP', date '2026-08-28', date '2026-08-28', time '16:00', time '18:00', 2.0, null, 'approvata', array['jrbruvt73ff8a8khkp6eo3ibo8@google.com']::text[], 54),
  ('Simone', 'F', date '2026-09-25', date '2026-09-25', null, null, null, null, 'approvata', array['g2huk1uodd8a1cebadbi6r0rs8@google.com']::text[], 55),
  ('Simone', 'F', date '2026-09-28', date '2026-09-28', null, null, null, null, 'approvata', array['0fghmmecmkbjp0gsc8mn04bbc0@google.com']::text[], 56),
  ('Andrea', 'PM', date '2026-09-08', date '2026-09-08', time '09:00', time '13:00', 4.0, null, 'approvata', null, 57),
  ('Daniel', 'PP', date '2026-09-30', date '2026-09-30', time '17:00', time '18:00', 1.0, 'visita medica', 'approvata', array['7abig3g2pvtlerjvvb0mk929mo@google.com']::text[], 58),
  ('Daniel', 'PP', date '2026-10-07', date '2026-10-07', time '17:00', time '18:00', 1.0, 'visita medica', 'approvata', array['2o9392hjqf7k4gq7aqa8vtgic0@google.com']::text[], 59),
  ('Daniel', 'PM', date '2026-09-09', date '2026-09-09', time '11:30', time '13:00', 2.0, 'visita medica', 'approvata', array['q29pqkarhp1sgv0e7s84ua0vgs@google.com']::text[], 60),
  ('Alessandro', 'PM', date '2026-09-16', date '2026-09-16', time '12:00', time '15:00', 2.0, 'visita medica', 'approvata', array['bg8p56d157vr2vf5qhklqoql8g@google.com']::text[], 61),
  ('Alessandro', 'PM', date '2026-09-22', date '2026-09-22', time '11:00', time '13:00', 2.0, 'visita medica', 'approvata', array['g7qgchusfvi87tcbu9lotb49es@google.com']::text[], 62),
  ('Alessandro', 'PP', date '2026-09-28', date '2026-09-28', time '14:00', time '18:00', 4.0, 'visita medica', 'approvata', array['dji4n1s6v7b7jl8o1p30f5rkhg@google.com']::text[], 63),
  ('AndreaMaria', 'F', date '2026-09-23', date '2026-09-23', null, null, null, null, 'approvata', array['s6nf03di25ug1ujd2vcp0lha10@google.com']::text[], 64),
  ('Simone', 'PM', date '2026-09-23', date '2026-09-23', time '14:00', time '15:00', 1.0, 'visita medica', 'approvata', array['rbr64b66mi3idipbh4cn9bri9o@google.com']::text[], 65),
  ('AndreaMaria', 'F', date '2026-10-13', date '2026-10-13', null, null, null, null, 'approvata', array['69j195jaqqmn4g1vqhnmaeevhg@google.com']::text[], 66),
  ('Alessandro', 'PM', date '2026-10-01', date '2026-10-01', time '09:00', time '13:00', 4.0, null, 'approvata', array['89pbps7ilm84dr12su9nklq80c@google.com']::text[], 67),
  ('Andrea', 'F', date '2026-10-09', date '2026-10-09', null, null, null, null, 'approvata', null, 68),
  ('Alessandro', 'F', date '2026-10-08', date '2026-10-08', null, null, null, '👶👶👶', 'approvata', array['1mvgcae6b35u89juljto3iskqs@google.com']::text[], 69),
  ('Alessandro', 'F', date '2026-10-09', date '2026-10-09', null, null, null, '👶👶👶', 'approvata', array['8iic4vma8rist0p4c2i0fkvsbc@google.com']::text[], 70),
  ('Alessandro', 'F', date '2026-10-13', date '2026-10-13', null, null, null, 'permesso paternità 1', 'approvata', array['97t5g1p94mopb8kmuqc9i5ghqc@google.com']::text[], 71),
  ('Alessandro', 'F', date '2026-10-16', date '2026-10-16', null, null, null, 'permesso paternità 2', 'approvata', array['pci0msl5e2koqu1sj7ds0kegoc@google.com']::text[], 72),
  ('Alessandro', 'PM', date '2026-10-15', date '2026-10-15', time '12:00', time '13:00', 1.0, 'pediatra', 'approvata', array['7bic44ufp1tbib11171m74rtes@google.com']::text[], 73),
  ('Alessandro', 'F', date '2026-10-20', date '2026-10-20', null, null, null, 'permesso paternità 3', 'approvata', array['gnu354d4gubov0chpjinkpegks@google.com']::text[], 74),
  ('Alessandro', 'F', date '2026-10-22', date '2026-10-22', null, null, null, 'permesso paternità 4', 'approvata', array['sk2nr58j8oou00k8v527fb5304@google.com']::text[], 75),
  ('Simone', 'PM', date '2026-12-16', date '2026-12-16', time '09:00', time '13:00', 4.0, 'visita medica', 'approvata', array['7fi7a89difslgu49dconbpka1o@google.com']::text[], 76),
  ('Alessandro', 'PM', date '2026-10-23', date '2026-10-23', time '09:00', time '11:00', 2.0, 'visita pediatra', 'approvata', array['fkba9n3gj8rkuk2v10eo3qcln0@google.com']::text[], 77),
  ('Alessandro', 'F', date '2026-10-27', date '2026-10-27', null, null, null, 'permesso paternità 5', 'approvata', array['loaaslu1vic9hn6464debt8pk4@google.com']::text[], 78),
  ('Alessandro', 'F', date '2026-10-30', date '2026-10-30', null, null, null, 'permesso paternità 6', 'approvata', array['bbjddpinpjogpvc3seumonvhg0@google.com']::text[], 79),
  ('Simona', 'F', date '2026-11-19', date '2026-11-20', null, null, null, null, 'approvata', array['tdg8kbjrruppjepvimna3r0gbc@google.com','6ilgkt49en1o1jak7qqveobauk@google.com']::text[], 80),
  ('Alessandro', 'PM', date '2026-12-10', date '2026-12-10', time '09:00', time '11:00', 2.0, 'visita pediatra', 'approvata', array['morbb4og5ccaq3kq69uu6aseak@google.com']::text[], 81),
  ('Simone', 'PP', date '2026-10-30', date '2026-10-30', time '14:00', time '15:00', 1.0, null, 'approvata', array['kon1rji9ov1r874ajscbi6d1kg@google.com']::text[], 82),
  ('Andrea', 'F', date '2026-11-05', date '2026-11-06', null, null, null, null, 'approvata', array['dhhv3mrn3igkbqk166ar1r4m88@google.com','s7uq4fnmuqllnhmmr1irg0murk@google.com']::text[], 83),
  ('Alessandro', 'F', date '2026-11-03', date '2026-11-03', null, null, null, 'permesso paternità 7', 'approvata', array['38im67dukdctceiioothqjslk0@google.com']::text[], 84),
  ('Simone', 'PP', date '2026-11-17', date '2026-11-17', time '14:00', time '15:00', 1.0, 'visita medica', 'approvata', array['jf95ieoo2nd4qld2it64qaccok@google.com']::text[], 85),
  ('Simone', 'PP', date '2026-11-12', date '2026-11-12', time '17:00', time '18:00', 1.0, 'visita medica', 'approvata', array['tp6nc8rnga3808s4e3mvcmj8ik@google.com']::text[], 86),
  ('Andrea', 'F', date '2027-01-04', date '2027-01-05', null, null, null, null, 'approvata', array['ud99nt0c7auj35aj02ibumnar4@google.com','baa8d7g19p0r6imuj7rotsbd70@google.com']::text[], 87),
  ('Andrea', 'F', date '2027-01-07', date '2027-01-08', null, null, null, null, 'approvata', array['i5gc7hqli5js43fmkjn2l2nqrs@google.com','3af2oaitipf0ftdnuusodl2600@google.com']::text[], 88),
  ('Alessandro', 'F', date '2026-11-10', date '2026-11-10', null, null, null, 'permesso paternità 8', 'approvata', array['sbd5frp0leos6jv92fdq2rhl48@google.com']::text[], 89),
  ('Alessandro', 'F', date '2026-11-12', date '2026-11-12', null, null, null, 'permesso paternità 9', 'approvata', array['hianhnpjdl1gordh3f20hqvtgo@google.com']::text[], 90),
  ('Alessandro', 'F', date '2026-12-03', date '2026-12-03', null, null, null, 'rogito casa nuova', 'approvata', array['f0up91dpatblgqbp9l189rtaa4@google.com']::text[], 91),
  ('Alessandro', 'F', date '2026-12-04', date '2026-12-04', null, null, null, 'trasloco', 'approvata', array['00l4o293mednpavkfjod3rk1j0@google.com']::text[], 92),
  ('Simone', 'F', date '2027-01-04', date '2027-01-08', null, null, null, null, 'in_attesa', null, 93),
  ('Alessandro', 'F', date '2026-11-20', date '2026-11-20', null, null, null, 'permesso paternità 10', 'approvata', array['bc0rs5bpdm450d1j71533isouk@google.com']::text[], 94),
  ('Alessandro', 'F', date '2026-11-24', date '2026-11-24', null, null, null, 'visite mediche varie', 'approvata', array['tjs9poimk5bma6m35vbd1uedeo@google.com']::text[], 95),
  ('Alessandro', 'PM', date '2026-11-27', date '2026-11-27', null, null, 4.0, 'visita medica', 'approvata', array['esggipmfng20ovhl61aj0uvi4s@google.com']::text[], 96),
  ('Alessandro', 'PM', date '2026-11-30', date '2026-11-30', time '11:00', time '15:00', 4.0, 'rogito casa attuale', 'approvata', array['uigkpfnen5s6paek20lik98u5c@google.com']::text[], 97),
  ('Andrea', 'PM', date '2026-11-18', date '2026-11-18', time '10:00', time '15:00', 4.0, null, 'approvata', array['6qscfq9jc9201k0h89ortd28vk@google.com']::text[], 98),
  ('Daniel', 'F', date '2026-12-21', date '2026-12-21', null, null, null, 'esami uni', 'approvata', array['j112ef5d7bl34vtk56kn3f2sho@google.com']::text[], 99),
  ('Alessandro', 'F', date '2026-12-31', date '2026-12-31', null, null, null, 'Ferie vere :) !!!!', 'in_attesa', null, 100),
  ('Alessandro', 'PM', date '2026-12-15', date '2026-12-15', time '09:00', time '11:00', 2.0, 'visita medica', 'approvata', array['ltu1tbhgm4bjak37mu7q7uc65s@google.com']::text[], 101),
  ('Alessandro', 'PM', date '2026-12-17', date '2026-12-17', time '14:00', time '16:00', 2.0, 'visita medica', 'approvata', array['k4erdt4qguc2ebup6oeg41fa5g@google.com']::text[], 102);

create temporary table import_abbinate on commit drop as
select i.*, p.id as profilo_id
from import_ferie i
join collegamenti c on c.nome_foglio = i.nome
join lateral (
  select pr.id
  from public.profili pr
  where lower(btrim(regexp_replace(coalesce(nullif(pr.nome_completo, ''), pr.nome, ''), '\s+', ' ', 'g')))
      = lower(btrim(c.nome_portale))
  order by pr.id
  limit 1
) p on true;

insert into public.richieste_assenza
  (profilo_id, tipo, data_inizio, data_fine, ora_inizio, ora_fine, ore, note, stato, google_event_ids)
select a.profilo_id, a.tipo, a.data_inizio, a.data_fine, a.ora_inizio, a.ora_fine, a.ore, a.note, a.stato, a.google_event_ids
from import_abbinate a
where not exists (
  select 1 from public.richieste_assenza r
  where r.profilo_id = a.profilo_id
    and r.tipo = a.tipo
    and r.data_inizio = a.data_inizio
    and r.data_fine = a.data_fine
    and coalesce(r.ora_inizio, time '00:00') = coalesce(a.ora_inizio, time '00:00')
);

-- Le richieste già importate con la versione precedente, se erano finite
-- sotto un altro profilo con lo stesso nome proprio, non vengono toccate:
-- controllale nella pagina Permessi e ferie.

alter table public.richieste_assenza enable trigger richieste_assenza_before_write;

-- Righe del foglio non importate perché il nome non ha un utente nel portale
select i.riga_foglio, i.nome, i.tipo, i.data_inizio
from import_ferie i
where not exists (select 1 from import_abbinate a where a.riga_foglio = i.riga_foglio)
order by i.riga_foglio;

commit;
