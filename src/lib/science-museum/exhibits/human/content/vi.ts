import type { ExhibitContent } from '@/lib/science-museum/types';

export const humanContentVi: ExhibitContent = {
  intro: {
    title: 'HÌNH HÀI CỦA THỜI GIAN',
    subtitle: 'Hành trình 500 triệu năm tạo nên chúng ta',
    beats: [
      'Giữa hàng trăm tỷ thiên hà lặng lẽ trôi trong bóng tối vô tận…',
      'Xuyên qua những dải bụi sao rực sáng của Dải Ngân Hà…',
      'Lướt qua một ngôi sao vàng rực cháy tỏa ánh sáng giữa khoảng không bao la…',
      'Hiện ra một hành tinh xanh thẫm, nơi nước lỏng, mây trắng và khoáng chất gặp nhau…',
      'Câu chuyện về chúng ta bắt đầu nơi đáy biển nông, từ một sinh vật bé nhỏ chưa hề có xương sống.',
    ],
  },
  outro: {
    message:
      'Từ một mầm sống bé nhỏ dưới đáy biển — đến loài duy nhất biết ngước nhìn lại chính ngôi nhà của mình.',
  },
  stages: {
    'stage-01-pikaia': {
      chapterName: 'Chương I: Từ đại dương lên mặt đất',
      speciesName: 'Họ hàng sớm của động vật có dây sống',
      scientificName: 'Pikaia gracilens',
      eraName: 'Kỷ Cambri',
      timeAgo: '~508 triệu năm trước',
      watermarkText: 'CAMBRIAN',
      telemetry: [
        { label: 'NIÊN ĐẠI', value: '508 triệu năm trước' },
        { label: 'MÔI TRƯỜNG', value: 'Đáy biển nông kỷ Cambri' },
        { label: 'BƯỚC NGOẶT', value: 'Dây sống mềm dọc cơ thể' },
      ],
      dossier: {
        hookSentence:
          'Chỉ dài bằng một ngón tay, nhưng sợi trục mềm dẻo bên trong cơ thể nhỏ bé này là phác thảo đầu tiên cho mọi bộ xương sống.',
        evolutionStory:
          'Giữa "vụ nổ" sự sống kỷ Cambri, khi đại dương lần đầu có những kẻ săn mồi sở hữu mắt và càng sắc, Pikaia là một trong những sinh vật sớm nhất mang dây sống — một sợi trục mềm chạy dọc lưng — cùng các khối cơ xếp hình chữ V giúp thân mình uốn lượn để bơi. Nó không nhất thiết là tổ tiên trực tiếp của chúng ta, nhưng là đại diện tiêu biểu cho bản thiết kế cơ thể gốc: đối xứng hai bên, có đầu, có đuôi và một trục thần kinh chạy dọc lưng. Bản thiết kế ấy về sau được cá, lưỡng cư, bò sát, thú và con người thừa hưởng.',
        legacyInYou:
          'Khi bạn còn là phôi thai vài tuần tuổi, một dây sống cũng từng xuất hiện trong cơ thể bạn, rồi trở thành khuôn để cột sống hình thành; dấu vết của nó vẫn còn trong lõi các đĩa đệm.',
      },
      hotspots: {
        anomalocaris: {
          roleLabel: 'THÙ ĐỊCH',
          title: 'Kẻ săn mồi Anomalocaris',
          hoverTeaser: 'Kẻ săn mồi nửa mét với mắt kép sắc bén và đôi càng đầy gai.',
          description:
            'Một trong những kẻ săn mồi lớn đầu tiên của đại dương, dài tới khoảng nửa mét, có đôi mắt kép tinh tường và hai càng đầy gai trước miệng. Áp lực từ những kẻ săn mồi như vậy góp phần thúc đẩy các sinh vật nhỏ phát triển giác quan nhạy bén và lối bơi linh hoạt để thoát thân.',
        },
        microbial_mat: {
          roleLabel: 'NGUỒN THỨC ĂN',
          title: 'Thảm vi sinh & Sinh vật phù du',
          hoverTeaser: 'Thảm vi khuẩn quang hợp và phù du nuôi sống cả đáy biển Cambri.',
          description:
            'Dưới đáy biển kỷ Cambri, các thảm vi khuẩn quang hợp và sinh vật phù du lơ lửng tạo nên nguồn năng lượng dồi dào cho cả hệ sinh thái. Nhiều sinh vật nhỏ như Pikaia có lẽ đã sống nhờ các hạt hữu cơ trôi trong dòng nước.',
        },
        burgess_shale: {
          roleLabel: 'BẰNG CHỨNG',
          title: 'Đá phiến Burgess',
          hoverTeaser: 'Lớp bùn mịn 508 triệu năm lưu giữ cả phần thân mềm quý hiếm.',
          description:
            'Ở dãy Rocky của Canada, lớp bùn mịn kỷ Cambri đã vùi lấp sinh vật nhanh tới mức lưu giữ được cả phần thân mềm. Chính tại đây, các nhà khoa học tìm thấy hóa thạch Pikaia cùng hàng trăm loài kỳ lạ khác — một cửa sổ hiếm hoi nhìn về đại dương 508 triệu năm trước.',
        },
      },
    },
    'stage-02-tiktaalik': {
      chapterName: 'Chương I: Từ đại dương lên mặt đất',
      speciesName: 'Cá có vây dạng chi',
      scientificName: 'Tiktaalik roseae',
      eraName: 'Kỷ Devon',
      timeAgo: '~375 triệu năm trước',
      watermarkText: 'DEVONIAN',
      telemetry: [
        { label: 'NIÊN ĐẠI', value: '375 triệu năm trước' },
        { label: 'MÔI TRƯỜNG', value: 'Vùng nước nông ven bờ' },
        { label: 'BƯỚC NGOẶT', value: 'Khớp cổ tay & cổ linh hoạt' },
      ],
      dossier: {
        hookSentence:
          'Khoảnh khắc một chiếc vây cá lần đầu biết chống xuống bùn để nâng cơ thể lên khỏi mặt nước.',
        evolutionStory:
          'Sống ở những dòng nước nông chằng chịt rễ cây và nghèo oxy, Tiktaalik mang hình hài nửa cá nửa động vật bốn chân. Nó vẫn có mang và vảy, nhưng đã có phổi đơn giản, hộp sọ dẹt với đôi mắt đặt trên đỉnh đầu, và một chiếc cổ cho phép quay đầu mà không cần xoay cả thân. Bên trong vây ngực ẩn chứa xương vai, khuỷu và cổ tay sơ khai, đủ chắc để chống đẩy cơ thể ở chỗ nước cạn.',
        legacyInYou:
          'Cánh tay bạn đang dùng để cầm nắm hay lướt màn hình theo đúng sơ đồ "1 xương trên – 2 xương dưới – nhiều xương nhỏ", sơ đồ đã xuất hiện trong vây của những loài cá như Tiktaalik.',
      },
      hotspots: {
        archaeopteris_forest: {
          roleLabel: 'MÔI TRƯỜNG',
          title: 'Rừng Archaeopteris đầu tiên',
          hoverTeaser: 'Những cánh rừng cổ đầu tiên phủ xanh đất liền và tạo vùng nước nông.',
          description:
            'Những khu rừng đầu tiên của Trái Đất, với các loài cây như Archaeopteris, phủ xanh đất liền, tạo ra đất màu và làm thay đổi khí quyển. Rễ và lá rụng của chúng biến bờ sông thành vùng nước nông chật hẹp — nơi một chiếc vây biết chống đẩy trở thành lợi thế lớn.',
        },
        arthropods: {
          roleLabel: 'NGUỒN THỨC ĂN',
          title: 'Chân khớp trên cạn',
          hoverTeaser: 'Nhện cổ và cuốn chiếu — nguồn đạm dồi dào đang chờ trên bờ.',
          description:
            'Trước khi động vật có xương sống lên bờ, đất liền đã là nhà của nhện cổ, cuốn chiếu và nhiều loài chân khớp khác. Nguồn thức ăn giàu đạm và ít cạnh tranh này là phần thưởng lớn cho những sinh vật dám rời khỏi mặt nước.',
        },
        dunkleosteus: {
          roleLabel: 'THÙ ĐỊCH',
          title: 'Cá bọc giáp khổng lồ Dunkleosteus',
          hoverTeaser: 'Cá bọc giáp khổng lồ với hàm xương sắc như lưỡi kéo ngoài biển sâu.',
          description:
            'Biển kỷ Devon có những loài cá bọc giáp dài nhiều mét với hàm xương sắc như lưỡi kéo. Vùng nước nông ven bờ là nơi tương đối an toàn khỏi những gã khổng lồ như vậy.',
        },
      },
    },
    'stage-03-purgatorius': {
      chapterName: 'Chương I: Từ đại dương lên mặt đất',
      speciesName: 'Họ hàng sớm của linh trưởng',
      scientificName: 'Purgatorius',
      eraName: 'Đầu Thế Paleocen, ngay sau va chạm thiên thạch',
      timeAgo: '~66 triệu năm trước',
      watermarkText: 'PALEOCENE',
      telemetry: [
        { label: 'NIÊN ĐẠI', value: '66 triệu năm trước' },
        { label: 'MÔI TRƯỜNG', value: 'Rừng hồi sinh sau thảm họa' },
        { label: 'BƯỚC NGOẶT', value: 'Mắt cá chân xoay linh hoạt để leo cây' },
      ],
      dossier: {
        hookSentence:
          'Khi những gã khổng lồ sụp đổ dưới bầu trời tro bụi, một sinh vật bé bằng con chuột đã lặng lẽ thừa kế cả hành tinh.',
        evolutionStory:
          'Suốt hơn 100 triệu năm, thú có vú phần lớn là những sinh vật nhỏ sống về đêm dưới cái bóng của khủng long. Khi thiên thạch Chicxulub xóa sổ khoảng ba phần tư số loài trên Trái Đất, kích thước nhỏ, khả năng giữ ấm thân nhiệt và chế độ ăn tạp giúp nhiều loài thú nhỏ sống sót. Purgatorius — một trong những họ hàng sớm nhất được biết của linh trưởng — xuất hiện ngay sau thảm họa. Xương mắt cá chân của nó cho thấy khả năng xoay bàn chân để bám cành, và hàm răng thích hợp với quả và côn trùng: những bước đầu của lối sống trên tán cây.',
        legacyInYou:
          'Đôi tay biết cầm nắm chắc chắn và hai mắt nhìn về phía trước của con người là di sản của hàng chục triệu năm linh trưởng sống trên cây — hành trình bắt đầu từ những họ hàng nhỏ bé như Purgatorius.',
      },
      hotspots: {
        meteor: {
          roleLabel: 'BIẾN CỐ',
          title: 'Thiên thạch Chicxulub',
          hoverTeaser: 'Tiểu hành tinh rộng 10 km khép lại kỷ nguyên khủng long.',
          description:
            'Một tiểu hành tinh rộng khoảng 10 km lao xuống vùng nay là bán đảo Yucatán (Mexico), tung bụi và khói che khuất Mặt Trời trong nhiều năm. Thảm họa khép lại thời đại khủng long và mở ra cơ hội cho thú có vú.',
        },
        dinosaur: {
          roleLabel: 'THÙ ĐỊCH',
          title: 'Cái bóng của khủng long',
          hoverTeaser: 'Hàng chục triệu năm sống về đêm giúp thú mài giũa thính giác và bộ lông.',
          description:
            'Trước va chạm, tổ tiên của các loài thú sống cùng khủng long suốt hàng chục triệu năm. Lối sống về đêm đã rèn cho thú thính giác nhạy, bộ lông giữ nhiệt và bộ não tương đối lớn so với cơ thể.',
        },
        burrow: {
          roleLabel: 'NƠI TRÚ ẨN',
          title: 'Hốc rễ cây & Hạt khô',
          hoverTeaser: 'Hốc rễ cây và hạt khô che chở những sinh vật nhỏ qua mùa đông tro bụi.',
          description:
            'Khi cây cối tàn lụi và các loài ăn thực vật lớn chết đói, những loài thú nhỏ có thể trú trong hốc rễ, sống nhờ hạt, côn trùng và lớp lá mục — những nguồn thức ăn còn sót lại sau thảm họa.',
        },
      },
    },
    'stage-04-lucy': {
      chapterName: 'Chương II: Đứng dậy giữa thảo nguyên',
      speciesName: 'Người vượn phương Nam (“Lucy”)',
      scientificName: 'Australopithecus afarensis',
      eraName: 'Thế Pliocen',
      timeAgo: '~3,2 triệu năm trước',
      watermarkText: 'PLIOCENE',
      telemetry: [
        { label: 'NIÊN ĐẠI', value: '3,2 triệu năm trước' },
        { label: 'DUNG TÍCH NÃO', value: '~430 cm³' },
        { label: 'BƯỚC NGOẶT', value: 'Đi thẳng bằng hai chân' },
      ],
      dossier: {
        hookSentence:
          'Trước khi bộ não kịp lớn lên, đôi chân đã đứng thẳng trước — giải phóng đôi tay cho cả một tương lai.',
        evolutionStory:
          'Khi khí hậu Đông Phi khô dần, rừng rậm thu hẹp và xen kẽ những trảng cỏ rộng. Australopithecus afarensis — nổi tiếng qua bộ xương "Lucy" tìm thấy ở Ethiopia năm 1974 — có khung chậu ngắn, rộng và khớp gối nằm thẳng dưới thân, giúp đi bằng hai chân rất tiết kiệm sức. Họ vẫn giữ cánh tay dài và ngón tay hơi cong, có lẽ để leo cây tìm thức ăn hay ngủ tránh thú dữ. Đứng thẳng giúp họ nhìn xa hơn, bớt hứng nắng gắt và rảnh tay mang theo thức ăn hay con nhỏ.',
        legacyInYou:
          'Đường cong chữ S của cột sống và vòm bàn chân đàn hồi giúp bạn đi bộ hàng giờ là thành quả của hàng triệu năm tiến hóa dáng đi thẳng, mà Lucy là một nhân chứng nổi tiếng.',
      },
      hotspots: {
        savanna: {
          roleLabel: 'MÔI TRƯỜNG',
          title: 'Thảo nguyên mở rộng',
          hoverTeaser: 'Đồng cỏ xen lùm cây mở rộng khiến dáng đi hai chân tiết kiệm sức hơn.',
          description:
            'Sự nâng lên của vùng tách giãn Đông Phi làm thay đổi lượng mưa, biến rừng liền mạch thành đồng cỏ xen lùm cây. Để đi giữa những cụm thức ăn cách xa nhau, đi bằng hai chân tiết kiệm năng lượng hơn đi bằng bốn chi.',
        },
        dinofelis: {
          roleLabel: 'THÙ ĐỊCH',
          title: 'Mèo răng kiếm Dinofelis',
          hoverTeaser: 'Mèo răng kiếm cỡ báo đốm từng rình mồi dọc bìa rừng Đông Phi.',
          description:
            'Loài mèo lớn cỡ báo đốm với răng nanh dẹt sắc, được cho là từng săn cả linh trưởng ở bìa rừng. Không có nanh vuốt mạnh, tổ tiên chúng ta có lẽ đã dựa vào việc sống theo nhóm để cảnh giới lẫn nhau.',
        },
        laetoli_footprints: {
          roleLabel: 'BẰNG CHỨNG',
          title: 'Dấu chân Laetoli',
          hoverTeaser: 'Dấu chân in trên tro núi lửa 3,66 triệu năm cho thấy bước đặt gót như ta.',
          description:
            'Khoảng 3,66 triệu năm trước ở Tanzania, vài cá thể — nhiều khả năng là Australopithecus afarensis — đã bước qua lớp tro núi lửa ẩm. Dấu chân hóa thạch cho thấy họ đặt gót trước và ngón cái nằm sát các ngón khác, rất giống cách chúng ta bước đi.',
        },
      },
    },
    'stage-05-habilis': {
      chapterName: 'Chương II: Đứng dậy giữa thảo nguyên',
      speciesName: 'Người khéo léo',
      scientificName: 'Homo habilis',
      eraName: 'Đầu Thế Pleistocen',
      timeAgo: '~2,1 triệu năm trước',
      watermarkText: 'OLDOWAN',
      telemetry: [
        { label: 'NIÊN ĐẠI', value: '2,1 triệu năm trước' },
        { label: 'DUNG TÍCH NÃO', value: '~610 cm³' },
        { label: 'BƯỚC NGOẶT', value: 'Chế tác công cụ đá có chủ đích' },
      ],
      dossier: {
        hookSentence:
          'Hai hòn đá đập vào nhau không chỉ tạo ra một lưỡi cắt sắc bén, mà còn mở khóa nguồn năng lượng nuôi lớn bộ não.',
        evolutionStory:
          'Là một trong những đại diện sớm nhất của chi Homo, Homo habilis có hộp sọ lớn hơn rõ rệt so với Australopithecus. Công cụ đá Oldowan — những hòn cuội được ghè để lộ cạnh sắc — xuất hiện từ khoảng 2,6 triệu năm trước, và Homo habilis là một trong những người đã chế tác, sử dụng chúng. Muốn có cạnh sắc, người thợ phải chọn đúng loại đá và ghè đúng góc. Với công cụ ấy, họ cắt được thịt và đập vỡ xương để lấy tủy giàu chất béo — nguồn "nhiên liệu" quý cho bộ não đang lớn dần.',
        legacyInYou:
          'Khả năng kẹp chính xác giữa ngón cái và các ngón khác, giúp bạn xâu kim hay cầm bút, đã được mài giũa qua hàng triệu năm chế tác và sử dụng công cụ.',
      },
      hotspots: {
        oldowan_tools: {
          roleLabel: 'CÔNG CỤ',
          title: 'Đá ghè Oldowan',
          hoverTeaser:
            'Những hòn cuội ghè sắc cạnh — "răng nanh nhân tạo" đầu tiên của loài người.',
          description:
            'Những hòn cuội được ghè vài nhát để lộ cạnh sắc. Tuy thô sơ, đây là bước nhảy lớn: con người bắt đầu tự tạo ra "răng nanh nhân tạo" thay vì chỉ dựa vào cơ thể mình.',
        },
        bone_marrow: {
          roleLabel: 'NGUỒN THỨC ĂN',
          title: 'Tủy xương giàu năng lượng',
          hoverTeaser: 'Đập vỡ xương ống mở ra nguồn tủy giàu béo nuôi lớn bộ não.',
          description:
            'Khi thú săn mồi đã ăn xong phần thịt, chỉ ai biết dùng đá đập vỡ xương mới lấy được phần tủy giàu calo và chất béo — nguồn dinh dưỡng quan trọng cho cơ quan "đói năng lượng" nhất là bộ não.',
        },
        giant_hyena: {
          roleLabel: 'THÙ ĐỊCH',
          title: 'Linh cẩu khổng lồ',
          hoverTeaser: 'Linh cẩu tiền sử nặng hơn trăm ký cạnh tranh khốc liệt trên thảo nguyên.',
          description:
            'Những loài linh cẩu cổ đại cỡ lớn cạnh tranh gay gắt quanh xác thú trên thảo nguyên. Người xưa phải phối hợp theo nhóm, cắt lấy phần cần thiết thật nhanh trước khi đối thủ kéo tới.',
        },
      },
    },
    'stage-06-erectus': {
      chapterName: 'Chương II: Đứng dậy giữa thảo nguyên',
      speciesName: 'Người đứng thẳng',
      scientificName: 'Homo erectus',
      eraName: 'Thế Pleistocen',
      timeAgo: '~1,5 triệu năm trước',
      watermarkText: 'PLEISTOCENE',
      telemetry: [
        { label: 'NIÊN ĐẠI', value: '1,5 triệu năm trước' },
        { label: 'DUNG TÍCH NÃO', value: '~600–1.100 cm³' },
        { label: 'BƯỚC NGOẶT', value: 'Rời châu Phi & làm quen với lửa' },
      ],
      dossier: {
        hookSentence:
          'Với đôi chân dài bền bỉ, họ nằm trong số những người đầu tiên bước ra khỏi châu Phi để khám phá phần còn lại của thế giới.',
        evolutionStory:
          'Homo erectus có tỷ lệ cơ thể gần giống chúng ta: chân dài, hông hẹp, và nhiều khả năng đã có làn da ít lông với nhiều tuyến mồ hôi, giúp đi bộ và chạy bền dưới nắng nóng. Từ khoảng 1,8 triệu năm trước, họ đã có mặt ngoài châu Phi — ở Georgia, Trung Quốc và đảo Java. Bằng chứng chắc chắn về việc dùng lửa có từ khoảng 1 triệu năm trước; lửa giúp nấu chín thức ăn, sưởi ấm và xua thú dữ. Đây là một trong những loài người tồn tại lâu nhất, kéo dài gần 2 triệu năm.',
        legacyInYou:
          'Hàm răng nhỏ và hệ tiêu hóa ngắn hơn so với loài vượn phần nào là di sản của việc ăn thức ăn đã được chế biến và nấu chín — giúp cơ thể dồn thêm năng lượng cho bộ não.',
      },
      hotspots: {
        campfire: {
          roleLabel: 'NĂNG LƯỢNG',
          title: 'Đống lửa trại',
          hoverTeaser: 'Ngọn lửa xua thú dữ, nấu chín thức ăn và kéo dài buổi tối quây quần.',
          description:
            'Lửa như một "dạ dày bên ngoài": nấu chín giúp thức ăn dễ tiêu, an toàn hơn và cung cấp nhiều năng lượng hơn. Lửa còn kéo dài buổi tối, tạo không gian để mọi người quây quần và gắn kết.',
        },
        acheulean_handaxe: {
          roleLabel: 'CÔNG CỤ',
          title: 'Rìu tay Acheulean',
          hoverTeaser: 'Rìu tay hình giọt nước cân xứng hai mặt theo hình dung có sẵn trong đầu.',
          description:
            'Công cụ hình giọt nước được ghè cân đối cả hai mặt. Để làm ra nó, người thợ phải hình dung sẵn hình dáng sản phẩm trước khi gõ nhát đầu tiên — một dấu hiệu của khả năng lập kế hoạch.',
        },
        out_of_africa: {
          roleLabel: 'NƠI Ở & DI CƯ',
          title: 'Mái đá & Hành trình rời châu Phi',
          hoverTeaser: 'Những bước chân bền bỉ đầu tiên vượt châu Phi tiến sang châu Á và châu Âu.',
          description:
            'Nhờ khả năng thích nghi và hợp tác, Homo erectus rời châu Phi từ khoảng 1,8 triệu năm trước, để lại dấu tích ở Dmanisi (Georgia), Trung Quốc và Java (Indonesia).',
        },
      },
    },
    'stage-07-neanderthal': {
      chapterName: 'Chương II: Đứng dậy giữa thảo nguyên',
      speciesName: 'Người Neanderthal',
      scientificName: 'Homo neanderthalensis',
      eraName: 'Cuối Thế Pleistocen',
      timeAgo: '~100.000 năm trước',
      watermarkText: 'GLACIAL',
      telemetry: [
        { label: 'NIÊN ĐẠI', value: '400.000 – 40.000 năm trước' },
        { label: 'DUNG TÍCH NÃO', value: '~1.450 cm³' },
        { label: 'BƯỚC NGOẶT', value: 'Chăm sóc cộng đồng & chinh phục giá lạnh' },
      ],
      dossier: {
        hookSentence:
          'Không hề thô lỗ hay kém cỏi — họ là những bậc thầy sinh tồn vạm vỡ, có bộ não lớn và biết chăm sóc nhau giữa Kỷ Băng Hà.',
        evolutionStory:
          'Tiến hóa ở châu Âu và Tây Á giá lạnh, người Neanderthal có lồng ngực rộng, tay chân chắc khỏe và khoang mũi lớn. Họ làm giáo gỗ gắn mũi đá, dùng nhựa vỏ cây bạch dương làm keo, thuộc da thú để khoác chống rét, và chăm sóc người bị thương hay già yếu trong nhiều năm. Khi Homo sapiens lan ra khỏi châu Phi, hai nhóm người đã gặp gỡ và có con chung ở nhiều nơi, trước khi người Neanderthal biến mất khoảng 40.000 năm trước.',
        legacyInYou:
          'Nếu tổ tiên của bạn từng sống ngoài châu Phi, khoảng 1–2% bộ gen của bạn đến từ người Neanderthal — một số đoạn gen trong đó ảnh hưởng tới hệ miễn dịch và làn da.',
      },
      hotspots: {
        glacier: {
          roleLabel: 'BIẾN CỐ KHÍ HẬU',
          title: 'Kỷ Băng Hà khắc nghiệt',
          hoverTeaser: 'Gió lạnh Kỷ Băng Hà rèn nên thân hình vạm vỡ giữ nhiệt vượt trội.',
          description:
            'Những đợt lạnh kéo dài hàng chục nghìn năm biến nhiều vùng châu Âu thành thảo nguyên băng giá. Sống sót đòi hỏi rất nhiều năng lượng mỗi ngày và kỹ năng giữ ấm bậc thầy.',
        },
        mammoth: {
          roleLabel: 'CON MỒI',
          title: 'Voi ma mút lông xoăn',
          hoverTeaser: 'Săn voi ma mút đòi hỏi tinh thần phối hợp chặt chẽ của cả nhóm.',
          description:
            'Một con voi ma mút cung cấp thịt và mỡ cho cả nhóm trong thời gian dài, cùng da, xương và ngà để dùng vào nhiều việc. Săn những con thú khổng lồ này ở cự ly gần đòi hỏi lòng dũng cảm và sự phối hợp chặt chẽ.',
        },
        levallois_spear: {
          roleLabel: 'CÔNG CỤ',
          title: 'Mũi giáo Levallois & Da thú',
          hoverTeaser: 'Kỹ thuật ghè đá tinh vi tạo mũi giáo sắc buộc chắc vào cán gỗ.',
          description:
            'Kỹ thuật ghè đá Levallois cho phép tạo ra mũi nhọn có hình dạng định trước. Người Neanderthal cũng biết thuộc da thú để giữ ấm trong bão tuyết.',
        },
        cave_shelter: {
          roleLabel: 'NƠI Ở',
          title: 'Hang đá sưởi ấm',
          hoverTeaser: 'Hang đá giữ ấm, nơi lưu lại dấu tích chăm sóc người già yếu và người bệnh.',
          description:
            'Hang động che gió tuyết và còn lưu giữ bằng chứng về lòng nhân ái: những bộ xương từng bị chấn thương nặng nhưng đã lành, như ở hang Shanidar (Iraq), cho thấy người bị thương đã được chăm sóc lâu dài.',
        },
      },
    },
    'stage-08-sapiens-early': {
      chapterName: 'Chương III: Hành trình Homo sapiens',
      speciesName: 'Homo sapiens thời Đồ đá cũ muộn',
      scientificName: 'Homo sapiens (Thời kỳ Đồ đá cũ muộn)',
      eraName: 'Thế Pleistocen muộn',
      timeAgo: '~40.000 năm trước',
      watermarkText: 'COGNITIVE',
      telemetry: [
        { label: 'NIÊN ĐẠI', value: 'Xuất hiện ~300.000 năm trước' },
        { label: 'DUNG TÍCH NÃO', value: '~1.350 cm³' },
        { label: 'BƯỚC NGOẶT', value: 'Ngôn ngữ phức tạp & tư duy biểu tượng' },
      ],
      dossier: {
        hookSentence:
          'Điều làm nên chúng ta không phải sức mạnh cơ bắp, mà là khả năng kể chuyện, tưởng tượng và hợp tác với cả những người chưa từng gặp.',
        evolutionStory:
          'Homo sapiens xuất hiện ở châu Phi khoảng 300.000 năm trước. Những dấu hiệu tư duy biểu tượng — như đất son được khắc họa tiết và chuỗi hạt vỏ ốc — tích lũy dần ở châu Phi, rồi bùng nở mạnh mẽ khi con người lan khắp thế giới. Nhờ ngôn ngữ linh hoạt, họ truyền lại kinh nghiệm, lên kế hoạch săn bắn phức tạp và gắn kết những cộng đồng lớn bằng niềm tin chung. Họ vẽ tranh trên vách hang, thổi sáo xương và làm đồ trang sức mang ý nghĩa.',
        legacyInYou:
          'Mỗi khi bạn rung động trước một bản nhạc, một bộ phim, hay cùng người lạ hướng tới một mục tiêu chung, bạn đang dùng chính năng lực tưởng tượng và hợp tác đã nở rộ từ thời kỳ này.',
      },
      hotspots: {
        cave_art: {
          roleLabel: 'VĂN HÓA',
          title: 'Tranh vẽ trên vách hang',
          hoverTeaser: 'Bò rừng và dấu bàn tay vẽ bằng thổ hoàng khẳng định tư duy biểu tượng.',
          description:
            'Những hình bò rừng, ngựa hoang vẽ bằng đất son và than củi — từ đảo Sulawesi (Indonesia, hơn 45.000 năm tuổi) tới hang Lascaux (Pháp, khoảng 17.000 năm tuổi) — cho thấy khả năng tư duy trừu tượng và mong muốn lưu giữ ký ức.',
        },
        bone_flute: {
          roleLabel: 'CÔNG CỤ & NGHỆ THUẬT',
          title: 'Sáo xương & Kim khâu',
          hoverTeaser: 'Sáo xương hơn 35.000 năm và kim khâu mở đầu âm nhạc, trang phục ấm.',
          description:
            'Chiếc sáo làm từ xương cánh kền kền tìm thấy ở hang Hohle Fels (Đức), hơn 35.000 năm tuổi, nằm trong số những nhạc cụ cổ nhất từng được biết. Kim khâu bằng xương giúp may quần áo vừa vặn, mở đường tới những vùng lạnh giá.',
        },
        hide_tent: {
          roleLabel: 'NƠI Ở',
          title: 'Lều da thú cộng đồng',
          hoverTeaser: 'Lều da thú và mạng lưới trao đổi mở rộng cộng đồng vượt xa một gia đình.',
          description:
            'Những khu trại dựng bằng khung gỗ hoặc xương và phủ da thú là điểm hẹn của các mạng lưới trao đổi đá quý, vỏ ốc biển trải dài hàng trăm cây số.',
        },
      },
    },
    'stage-09-agriculture': {
      chapterName: 'Chương III: Hành trình Homo sapiens',
      speciesName: 'Cư dân định cư & Bình minh văn minh',
      scientificName: 'Homo sapiens (Thời kỳ Đồ đá mới – Sơ sử)',
      eraName: 'Thế Holocen',
      timeAgo: '~10.000 – 5.000 năm trước',
      watermarkText: 'NEOLITHIC',
      telemetry: [
        { label: 'NIÊN ĐẠI', value: '~10.000 – 5.000 năm trước' },
        { label: 'MÔI TRƯỜNG', value: 'Thung lũng sông màu mỡ' },
        { label: 'BƯỚC NGOẶT', value: 'Thuần hóa cây trồng & phát minh chữ viết' },
      ],
      dossier: {
        hookSentence:
          'Khi hạt giống đầu tiên được gieo xuống đất và nét chữ đầu tiên được khắc lên đất sét, con người bắt đầu tự viết nên lịch sử của mình.',
        evolutionStory:
          'Khi Kỷ Băng Hà kết thúc và khí hậu ổn định hơn, con người ở nhiều nơi đã độc lập thuần hóa cây trồng và vật nuôi: lúa mì, lúa mạch ở vùng Lưỡi liềm Màu mỡ; lúa gạo ở lưu vực sông Dương Tử; kê ở lưu vực Hoàng Hà; ngô ở Trung Mỹ. Lương thực dư thừa giúp dân số tăng, làng mạc rồi thành thị ra đời, kéo theo sự phân công lao động. Để ghi chép kho thóc và thuế, chữ viết xuất hiện cách đây hơn 5.000 năm — từ đó tri thức không còn mất đi theo mỗi thế hệ.',
        legacyInYou:
          'Bữa cơm mỗi ngày, thành phố bạn sống, luật lệ và từng dòng chữ bạn đang đọc đều xây trên nền móng của cuộc chuyển mình sang nông nghiệp.',
      },
      hotspots: {
        wheat_field: {
          roleLabel: 'THỨC ĂN',
          title: 'Ruộng ngũ cốc & Gia súc',
          hoverTeaser: 'Gieo hạt lúa mì, lúa gạo và thuần hóa gia súc nuôi sống dân số đông đảo.',
          description:
            'Chọn giữ những hạt giống không tự rụng và thuần hóa cừu, dê, bò, lợn đã biến một mảnh đất nhỏ thành nguồn nuôi sống hàng nghìn người.',
        },
        cuneiform_tablet: {
          roleLabel: 'VĂN HÓA',
          title: 'Bảng đất sét chữ hình nêm',
          hoverTeaser:
            'Những nét chữ đầu tiên khắc trên đất sét giúp tri thức vượt qua trí nhớ cá nhân.',
          description:
            'Ra đời ở Lưỡng Hà khoảng 3.200 năm trước Công nguyên, những bảng đất sét ban đầu dùng để ghi sổ sách, rồi dần trở thành nơi lưu giữ văn chương, toán học và thiên văn.',
        },
        mudbrick_house: {
          roleLabel: 'NƠI Ở',
          title: 'Nhà gạch bùn & Kho thóc',
          hoverTeaser: 'Nhà gạch bùn và kho thóc đặt nền móng cho làng mạc, thị trấn và đô thị cổ.',
          description:
            'Nhà cửa kiên cố tạo ra khái niệm "quê hương" và của cải lâu dài, đặt viên gạch đầu tiên cho các đô thị cổ đại.',
        },
      },
    },
    'stage-10-industrial': {
      chapterName: 'Chương III: Hành trình Homo sapiens',
      speciesName: 'Xã hội cơ khí & Đô thị hóa',
      scientificName: 'Homo sapiens (Kỷ nguyên Công nghiệp)',
      eraName: 'Thế Holocen',
      timeAgo: 'Thế kỷ 18 – 19',
      watermarkText: 'INDUSTRIAL',
      telemetry: [
        { label: 'NIÊN ĐẠI', value: '~1760 – 1900' },
        { label: 'NĂNG LƯỢNG', value: 'Than đá, hơi nước & điện' },
        { label: 'BƯỚC NGOẶT', value: 'Cơ giới hóa & sản xuất hàng loạt' },
      ],
      dossier: {
        hookSentence:
          'Con người khai mở nguồn năng lượng tích tụ hàng trăm triệu năm dưới lòng đất, biến sức mạnh máy móc thành động cơ của cả hành tinh.',
        evolutionStory:
          'Chỉ trong khoảng hai thế kỷ, động cơ hơi nước, đường sắt và điện đã làm thay đổi đời sống ở nhiều nơi trên thế giới sâu sắc hơn hàng nghìn năm trước đó. Máy móc gánh bớt sức lao động cơ bắp, y học và vệ sinh công cộng đẩy lùi dịch bệnh giúp tuổi thọ tăng mạnh, còn máy in chạy bằng hơi nước đưa sách báo đến hàng triệu người. Nhưng đây cũng là lúc hoạt động của một loài sinh vật bắt đầu làm thay đổi rõ rệt thành phần khí quyển Trái Đất.',
        legacyInYou:
          'Nhịp sống theo đồng hồ từng phút, mạng lưới giao thông tốc độ cao và dòng điện thắp sáng ngôi nhà bạn đều bắt nguồn từ cuộc cách mạng này.',
      },
      hotspots: {
        steam_engine: {
          roleLabel: 'CÔNG CỤ BƯỚC NGOẶT',
          title: 'Động cơ hơi nước & Đường sắt',
          hoverTeaser: 'Động cơ hơi nước giải phóng sức lao động khỏi giới hạn cơ bắp và sức gió.',
          description:
            'Lần đầu tiên vận tải trên đất liền không còn phụ thuộc vào sức người hay sức ngựa; khoảng cách giữa các thành phố bị thu hẹp từ nhiều ngày xuống còn vài giờ.',
        },
        smokestack: {
          roleLabel: 'MÔI TRƯỜNG',
          title: 'Ống khói & Bầu khí quyển thay đổi',
          hoverTeaser:
            'Những ống khói than đá đánh dấu thời đại con người biến đổi cả khí hậu hành tinh.',
          description:
            'Đốt than, dầu và khí giải phóng lượng lớn khí nhà kính từng bị chôn vùi từ thời cổ đại, đặt ra thách thức khí hậu lớn nhất của thế kỷ 21.',
        },
        press_and_light: {
          roleLabel: 'TRI THỨC & ĐỜI SỐNG',
          title: 'Máy in hơi nước & Ánh sáng điện',
          hoverTeaser: 'Máy in hơi nước và đèn điện lan tỏa tri thức khắp hành tinh ngày đêm.',
          description:
            'Sách báo giá rẻ giúp nhiều người biết đọc hơn bao giờ hết, còn bóng đèn điện giúp các thành phố sáng rực khi màn đêm buông xuống.',
        },
      },
    },
    'stage-11-digital': {
      chapterName: 'Chương III: Hành trình Homo sapiens',
      speciesName: 'Con người hiện đại & Kỷ nguyên số',
      scientificName: 'Homo sapiens (Thế kỷ 21)',
      eraName: 'Hiện tại',
      timeAgo: 'Thế kỷ 20 – Nay',
      watermarkText: 'ANTHROPOCENE',
      telemetry: [
        { label: 'NIÊN ĐẠI', value: 'Thế kỷ 20 – Hiện tại' },
        { label: 'KẾT NỐI', value: 'Mạng tri thức toàn cầu & trí tuệ nhân tạo' },
        { label: 'BƯỚC NGOẶT', value: 'Vi mạch & bay vào không gian' },
      ],
      dossier: {
        hookSentence:
          'Từ hòn đá ghè thô sơ đến vi mạch chứa hàng tỷ bóng bán dẫn — trí tuệ con người nay kết nối thành một mạng lưới bao quanh Trái Đất.',
        evolutionStory:
          'Chỉ trong vài thập kỷ, nhân loại đã khắc hàng tỷ công tắc siêu nhỏ lên những phiến silicon, kết nối hàng tỷ người qua Internet, đọc trọn bộ gen người (hoàn tất năm 2003) và tạo ra trí tuệ nhân tạo. Ở ngã rẽ của thế kỷ 21, thách thức lớn nhất của Homo sapiens không còn là sống sót trước thú dữ, mà là dùng chính trí tuệ của mình để sống hài hòa với thiên nhiên và vươn ra ngoài hành tinh mẹ.',
        legacyInYou:
          'Chính bạn là chương tiếp theo của hành trình 500 triệu năm này — mỗi lựa chọn hôm nay đều góp phần định hình tương lai của loài người và Trái Đất.',
      },
      hotspots: {
        microchip: {
          roleLabel: 'CÔNG CỤ',
          title: 'Vi mạch & Trí tuệ nhân tạo',
          hoverTeaser: 'Hàng tỷ bóng bán dẫn trên phiến silicon nối dài sức phân tích của trí tuệ.',
          description:
            'Nếu công cụ đá nối dài đôi tay, thì máy tính và trí tuệ nhân tạo đang nối dài khả năng phân tích, sáng tạo và giải quyết những bài toán phức tạp của bộ não.',
        },
        green_city: {
          roleLabel: 'NƠI Ở',
          title: 'Đô thị xanh & Năng lượng tái tạo',
          hoverTeaser:
            'Kiến trúc sinh thái, điện gió và mặt trời hướng tới sống hài hòa cùng thiên nhiên.',
          description:
            'Điện mặt trời, điện gió và kiến trúc sinh thái đánh dấu nỗ lực chuyển từ khai thác sang phát triển bền vững cùng thiên nhiên.',
        },
        rocket_telescope: {
          roleLabel: 'KHÁT VỌNG',
          title: 'Tên lửa & Kính thiên văn không gian',
          hoverTeaser:
            'Những "đôi mắt" gửi ra vũ trụ giúp nhân loại lần tìm chính cội nguồn của mình.',
          description:
            'Lần đầu tiên trong lịch sử sự sống trên Trái Đất, một loài sinh vật đã gửi những "đôi mắt" ra ngoài vũ trụ để tìm hiểu nguồn gốc của chính mình.',
        },
      },
    },
  },
  map: {
    title: 'Bản đồ tiến hóa',
    intro:
      'Tiến hóa không phải một bậc thang đi lên, mà là một cái cây nhiều nhánh. Mười một trưng bày bạn vừa đi qua là những đại diện cho các bước ngoặt lớn — không phải một chuỗi tổ tiên nối tiếp nhau. Có những nhánh họ hàng từng sống cùng thời với tổ tiên chúng ta, rồi lụi tàn.',
    legendExhibit: 'Trưng bày',
    legendBranch: 'Nhánh họ hàng',
    legendCurrent: 'Bạn đang ở đây',
    footnote: 'Niên đại là ước tính khoa học và có thể được điều chỉnh khi có phát hiện mới.',
    branches: {
      paranthropus: {
        name: 'Paranthropus boisei',
        scientificName: 'Paranthropus boisei',
        periodLabel: '~2,3 – 1,2 triệu năm trước',
        summary:
          '"Người hạt dẻ" với hàm và răng hàm khổng lồ để nhai thức ăn cứng. Sống cùng thời với Homo sớm ở Đông Phi rồi tuyệt chủng — một nhánh bên, không phải tổ tiên của chúng ta.',
      },
      heidelbergensis: {
        name: 'Homo heidelbergensis',
        scientificName: 'Homo heidelbergensis',
        periodLabel: '~700.000 – 200.000 năm trước',
        summary:
          'Có thể là họ hàng gần với tổ tiên chung của người Neanderthal và Homo sapiens; các nhà khoa học vẫn đang tranh luận về vị trí chính xác của nhóm này.',
      },
      naledi: {
        name: 'Homo naledi',
        scientificName: 'Homo naledi',
        periodLabel: '~335.000 – 236.000 năm trước',
        summary:
          'Phát hiện trong một hệ thống hang sâu ở Nam Phi; bộ não nhỏ nhưng sống cùng thời với Homo sapiens sớm — minh chứng rằng tiến hóa không đi theo một đường thẳng.',
      },
      denisovan: {
        name: 'Người Denisova',
        periodLabel: '~400.000 – 50.000 năm trước',
        summary:
          'Nhánh "chị em" của người Neanderthal ở châu Á, được biết đến chủ yếu qua DNA từ một mẩu xương ngón tay. Gen của họ vẫn còn ở nhiều người Đông Nam Á hải đảo, Papua và giúp người Tây Tạng thích nghi với độ cao.',
      },
      floresiensis: {
        name: 'Homo floresiensis',
        scientificName: 'Homo floresiensis',
        periodLabel: '~100.000 – 50.000 năm trước',
        summary:
          '"Người Hobbit" cao khoảng 1 mét trên đảo Flores (Indonesia) — một nhánh người nhỏ bé sống biệt lập trên đảo trong thời gian rất dài.',
      },
    },
  },
};
