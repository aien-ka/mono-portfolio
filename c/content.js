// C案の作品とイベント情報。公開する内容だけを記載してください。

const works=[
{key:'a',title:'Art book',cat:'Editorial',jp:'書籍・エディトリアルの掲載例'},
{key:'b',title:'Blue landscape',cat:'Illustration',jp:'イラストレーションの掲載例'},
{key:'c',title:'Visual identity',cat:'Graphic',jp:'グラフィックデザインの掲載例'},
{key:'d',title:'Objects & forms',cat:'Graphic',jp:'パッケージ・立体作品の掲載例'}];
const catalogWorks=[
...works,
{key:'e',title:'Blue type',cat:'Graphic',jp:'タイポグラフィと版画の掲載例'},
{key:'f',title:'Field notes',cat:'Graphic',jp:'展覧会のアートディレクション掲載例'},
{key:'g',title:'The quiet tree',cat:'Illustration',jp:'木炭によるイラストレーション掲載例'},
{key:'h',title:'Paper studies',cat:'Editorial',jp:'ブックデザインの掲載例'},
{key:'i',title:'City walk',cat:'Illustration',jp:'エディトリアルイラストの掲載例'},
{key:'j',title:'Still objects',cat:'Graphic',jp:'オブジェクトと撮影の掲載例'}];
const storyWorks=[catalogWorks[6],catalogWorks[8],catalogWorks[0],catalogWorks[4],catalogWorks[1],catalogWorks[2],catalogWorks[5],catalogWorks[3],catalogWorks[7],catalogWorks[9]];
const storyCategories=['Illustration','Graphic','Editorial'];
// Cのイベント告知：posterImage に画像名を指定、実際のイベントなら demo=false、開催予定がなければ active=false。
const storyEvent={active:true,demo:true,posterImage:'',title:'Works on paper',date:'開催日・会場未定（掲載サンプル）',description:'展覧会やイベントを開催する際に、ポスター・開催日・会場・詳細を掲載できます。現在は掲載枠のサンプルで、実際の開催告知ではありません。'};
// Cの個別作品情報を必要に応じてキー a〜j ごとに登録できる。
const cWorkDetails={/* g:{year:'2026',spec:'木炭 / 紙',description:'作品紹介文'} */};
