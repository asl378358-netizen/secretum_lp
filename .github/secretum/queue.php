<?php
declare(strict_types=1);
// Install outside www. Only the two tiny, fixed dispatchers are in the document roots.
ini_set('display_errors','0');
ini_set('log_errors','0');
umask(0077);
const SITES=['secretum.top'=>['retail'],'pro.secretum.top'=>['project','video','access']];
const OWNER=1368, START_STAGE='NEW', SYSTEM='SECRETUM', LIMIT=2000000;
const CHANNELS=['phone'=>'Телефон','max'=>'MAX','telegram'=>'Telegram'];
define('LAB',defined('LOCAL_LEAD_TEST') && in_array(PHP_SAPI,['cli-server','cli'],true));
const HOME=__DIR__;
function nowS():int {return LAB && is_file(HOME.'/clock')?(int)file_get_contents(HOME.'/clock'):time();}
function j($v):string{return json_encode($v,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);}
function readJson($f):array{return is_file($f)?json_decode(file_get_contents($f),true,64,JSON_THROW_ON_ERROR):[];}
function saveJson($f,$v):void{
    $tmp=$f.'.'.bin2hex(random_bytes(6));
    if(file_put_contents($tmp,j($v))===false||!rename($tmp,$f)) throw new RuntimeException('write');
}
class Reject extends RuntimeException {}
function ensure($ok,int $code=422):void{if(!$ok)throw new Reject('invalid',$code);}
function limited($v,int $size=120):string{
    return is_string($v) && mb_check_encoding($v,'UTF-8') ? mb_substr(trim(preg_replace('/[\p{C}\s]+/u',' ',$v)),0,$size) : '';
}
function numberOf($v):string{
    if(!is_string($v)||!preg_match('~^\+?[0-9 ()-]{7,32}$~D',trim($v)))return '';
    $n=preg_replace('/\D/','',$v);
    if(!preg_match('/^[1-9]\d{6,14}$/D',$n)||preg_match('/^(\d)\1+$/D',$n))return '';
    if(str_starts_with(trim($v),'+'))return $n[0]==='7'&&strlen($n)!==11?'':'+'.$n;
    if(strlen($n)===11&&$n[0]==='8')return '+7'.substr($n,1);
    return strlen($n)===11&&$n[0]==='7'?'+'.$n:$n;
}
function settings(string $site,bool $qa=false):array{
    $off=['active'=>false,'assist'=>false,'max'=>LIMIT,'rev'=>'','helpRev'=>'','ttl'=>0];
    if($qa||LAB){
        return ['active'=>true,'policy'=>'/test-policy','consent'=>'/test-consent','assist'=>'/test-help','rev'=>'simulation-1','helpRev'=>'simulation-1','ttl'=>86400,'max'=>LIMIT,'test'=>true];
    }
    $c=readJson(HOME.'/approval.json')[$site]??[];
    $docs=static function($s)use($site){
        $p=dirname(HOME).'/www/'.$site.$s;
        return preg_match('~^/legal/[a-zA-Z0-9_-]+\.(pdf|html)$~D',$s)&&is_file($p)&&filesize($p)>100;
    };
    if(empty($c['enabled'])||empty($c['approved'])||empty($c['notificationChecked'])||empty($c['rfChecked'])||
       empty($c['rev'])||!$docs($c['policy']??'')||!$docs($c['consent']??'')||!is_file(HOME.'/crm.key'))return $off;
    if(empty($c['assistEnabled'])||empty($c['helpRev'])||!$docs($c['assist']??'')||($c['ttl']??0)<600)$c['assist']=false;
    $c['active']=true;
    return $c+$off;
}
function db():PDO{
    static $db;
    if($db)return $db;
    $db=new PDO('sqlite:'.HOME.'/leads.sqlite',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
    $db->exec("PRAGMA busy_timeout=10000; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS requests(site TEXT,id TEXT,owner TEXT,kind TEXT,seq INTEGER,state TEXT,data TEXT,created INTEGER,updated INTEGER,due INTEGER,expires INTEGER,crm INTEGER,remote TEXT,test INTEGER,PRIMARY KEY(site,id));
      CREATE TABLE IF NOT EXISTS jobs(site TEXT,id TEXT,run INTEGER,tries INTEGER,uncertain INTEGER,reason TEXT,PRIMARY KEY(site,id),FOREIGN KEY(site,id) REFERENCES requests(site,id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS files(site TEXT,id TEXT,hash TEXT,name TEXT,bytes BLOB,sent INTEGER,PRIMARY KEY(site,id,hash),FOREIGN KEY(site,id) REFERENCES requests(site,id) ON DELETE CASCADE);
      CREATE TABLE IF NOT EXISTS limits(h TEXT PRIMARY KEY,period INTEGER,n INTEGER);
      CREATE INDEX IF NOT EXISTS scheduled ON jobs(run);");
    return $db;
}
function sql($s,...$p):PDOStatement{$q=db()->prepare($s);$q->execute($p);return $q;}
function atom(callable $fn){
    db()->exec('BEGIN IMMEDIATE');
    try{$x=$fn();db()->exec('COMMIT');return $x;}catch(Throwable $e){db()->exec('ROLLBACK');throw $e;}
}
function locked(callable $fn,bool $wait=true){
    $lock=fopen(HOME.'/dispatch.lock','c+');
    if(!$lock||!flock($lock,LOCK_EX|($wait?0:LOCK_NB)))throw new RuntimeException('lock');
    try{return $fn();}finally{flock($lock,LOCK_UN);fclose($lock);}
}
function requestRow($site,$id){return sql('SELECT * FROM requests WHERE site=? AND id=?',$site,$id)->fetch();}
function schedule($site,$id,$due):void{
    sql("INSERT INTO jobs VALUES(?,?,?,0,0,'') ON CONFLICT(site,id) DO UPDATE SET run=excluded.run,tries=0,reason=CASE WHEN uncertain=1 THEN reason ELSE '' END",$site,$id,$due);
}
function quota($key,$max,int $seconds=600){
    $t=nowS();$h=hash('sha256',$key.floor($t/$seconds));
    sql('INSERT INTO limits VALUES(?,?,1) ON CONFLICT(h) DO UPDATE SET n=n+1',$h,$t);
    ensure((int)sql('SELECT n FROM limits WHERE h=?',$h)->fetchColumn()<=$max,429);
}
function egger($e):?array{
    if(!is_array($e)||($e['version']??'')!=='2026-12-14.1')return null;
    $same=($e['room']??-1)===3;
    $keys=['version','code','structure','widthMm','heightMm','finish','opening','room','wall'];
    if($same)$keys=array_merge($keys,['wallMode','wallCode','wallStructure','interior']);
    if(array_diff($keys,array_keys($e))||array_diff(array_keys($e),$keys))return null;
    foreach(['widthMm'=>[600,700,800,900,1000],'heightMm'=>[2200,2400,2700,2900,3200],
        'finish'=>['aluminium','black','champagne'],'opening'=>['toward','away'],'room'=>[0,1,2,3],'wall'=>$same?[null]:range(0,11)] as $k=>$values)
        if(!in_array($e[$k],$values,true))return null;
    if($same&&($e['wallMode']!=='match-door'||$e['interior']!=='japandi'||$e['wallCode']!==$e['code']||$e['wallStructure']!==$e['structure']))return null;
    try{$cat=readJson(dirname(HOME).'/www/pro.secretum.top/studio/wood/catalog.json');}catch(Throwable){return null;}
    foreach($cat as $d)if($e['code']===$d['code']&&$e['structure']===$d['st'])return $e+['name'=>$d['name']];
    return null;
}
function optionalData(array $p,string $kind,array &$warnings):array{
    $a=[];
    if(!empty($p['email'])&&$kind==='access'){
        $mail=limited($p['email'],255);
        if(strlen($mail)<=254&&filter_var($mail,FILTER_VALIDATE_EMAIL))$a['email']=$mail;
        else $warnings[]='Почта не добавлена.';
    }
    if(!in_array($kind,['retail','project'],true))return $a;
    if(!empty($p['link'])){
        $link=limited($p['link'],2049);
        if(strlen($link)<=2048&&filter_var($link,FILTER_VALIDATE_URL)&&in_array(strtolower(parse_url($link,PHP_URL_SCHEME)),['http','https'],true)&&!parse_url($link,PHP_URL_USER))$a['link']=$link;
        else $warnings[]='Ссылка не добавлена.';
    }
    if(!empty($p['photoId'])){
        $code=limited($p['photoId'],10);
        if(preg_match('/^(0[1-9]|[1-3]\d|4[0-3])$/D',$code)&&($kind==='retail'||!in_array((int)$code,[26,27,28,29,30,31,32,35,37,43])))$a['photoId']=$code;
        else $warnings[]='Фото не найдено.';
    }
    if($kind==='project'){
        $finish=limited($p['finish']??'',500);
        if(!empty($p['egger'])||str_starts_with($finish,'EGGER')){
            $e=egger($p['egger']??null);
            if($e)$a['egger']=$e;else $warnings[]='Декор EGGER не добавлен. Выберите его заново.';
        }elseif($finish!=='')$a['finish']=$finish;
    }
    return $a;
}
function uploadInfo($file):array{
    ensure(($file['error']??1)===UPLOAD_ERR_OK&&($file['size']??0)>0&&$file['size']<=LIMIT&&is_uploaded_file($file['tmp_name']));
    $path=$file['tmp_name'];$data=file_get_contents($path);$ext=strtolower(pathinfo($file['name'],PATHINFO_EXTENSION));
    $mime=(new finfo(FILEINFO_MIME_TYPE))->file($path);
    ensure(!str_contains(strtolower($data),'<?php')&&!str_contains(strtolower(substr($data,0,500)),'<script'));
    switch($ext){
    case 'jpg':case 'jpeg':case 'png':case 'webp':
        $size=@getimagesize($path);
        ensure($size&&$size[0]*$size[1]<=16000000&&$size['mime']===$mime&&$mime==='image/'.($ext==='jpg'?'jpeg':$ext));
        ensure((bool)@imagecreatefromstring($data));break;
    case 'pdf':
        ensure($mime==='application/pdf'&&str_starts_with($data,'%PDF-')&&str_contains(substr($data,-1024),'%%EOF')&&!preg_match('~/JavaScript|/Launch|/EmbeddedFile|/JS\b|/OpenAction~i',$data));break;
    case 'dxf':ensure(preg_match('/^\s*0\s+SECTION\b/i',$data)&&preg_match('/\bEOF\s*$/D',$data)&&!str_contains($data,"\0"));break;
    case 'dwg':ensure(preg_match('/^AC10[0-9]{2}\x00/',$data)&&strlen($data)>1024);break;
    case 'xlsx':case 'docx':case 'pptx':
        $z=new ZipArchive();ensure($z->open($path)===true&&$z->numFiles<1000&&$z->locateName('[Content_Types].xml')!==false);
        $main=['docx'=>'word/document.xml','xlsx'=>'xl/workbook.xml','pptx'=>'ppt/presentation.xml'][$ext];
        ensure($z->locateName($main)!==false);$total=0;
        for($i=0;$i<$z->numFiles;$i++){$entry=$z->statIndex($i);$total+=$entry['size'];ensure($total<25000000&&!preg_match('~vbaProject|embeddings/|\.exe$|\.php|\.\./|^/~i',$entry['name']));}
        $z->close();break;
    default:ensure(false);
    }
    $base=preg_replace('~[^\pL\pN _-]~u','_',limited(pathinfo($file['name'],PATHINFO_FILENAME),65));
    return [hash('sha256',$data),($base?:'project').'.'.$ext,$data];
}
function acceptRequest($site,$owner,$cfg,$p,$file=null):array{
    $now=nowS();$op=$p['op']??'';$id=$p['id']??'';$kind=$p['kind']??'';$seq=$p['seq']??0;$test=(int)!empty($cfg['test']);
    ensure(is_string($id)&&preg_match('/^[a-f0-9]{32}$/D',$id)&&in_array($kind,SITES[$site],true)&&is_int($seq)&&$seq>0&&$seq<100000000);
    ensure(empty($p['address2'])&&($p['rev']??null)===$cfg['rev']&&in_array($op,['submit','amend','help','activity','cancel','file'],true));
    $r=requestRow($site,$id);
    if($r)ensure(hash_equals($r['owner'],$owner)&&$r['kind']===$kind&&(int)$r['test']===$test,403);
    $prior=$r['state']??'';
    $a=$r?json_decode($r['data'],true,32,JSON_THROW_ON_ERROR):[];
    if($op==='file'){
        ensure($prior==='full'&&in_array($kind,['retail','project'],true)&&$r['updated']>$now-86400,409);
        [$hash,$filename,$blob]=uploadInfo($file);
        if(!sql('SELECT 1 FROM files WHERE site=? AND id=? AND hash=?',$site,$id,$hash)->fetchColumn()){
            ensure(sql('SELECT count(*) FROM files WHERE site=? AND id=?',$site,$id)->fetchColumn()<6,413);
            $q=db()->prepare('INSERT INTO files VALUES (?,?,?,?,?,0)');
            foreach([$site,$id,$hash,$filename,$blob] as $i=>$v)$q->bindValue($i+1,$v,$i===4?PDO::PARAM_LOB:PDO::PARAM_STR);
            $q->execute();schedule($site,$id,$now);
        }
        return ['attached'=>true];
    }
    if($op==='submit'&&$prior==='full')return ['accepted'=>true,'warnings'=>$a['warnings']??[],'duplicate'=>true];
    if($op!=='amend'&&$op!=='submit'&&$prior==='full')return ['cancelled'=>true];
    if($op!=='submit'&&$r&&$r['seq']>=$seq)return ['cancelled'=>$prior==='cancelled','saved'=>$prior==='help'&&$r['seq']===$seq,'stale'=>true];
    $expires=0;$due=$now;$result=[];
    if(in_array($op,['submit','help'],true)){
        $phone=numberOf($p['phone']??null);$ch=$p['channel']??null;
        ensure($phone!==''&&is_string($ch)&&isset(CHANNELS[$ch])&&($p['consent']??null)===true);
        $a=['phone'=>$phone,'channel'=>$ch,'at'=>$now,'rev'=>$cfg['rev'],'consent'=>true];
        if(!$r)quota('new'.$owner,LAB?200:10,3600);
    }
    if($op==='help'||$op==='activity'){
        ensure(!empty($cfg['assist']),403);
        if($op==='help'){
            ensure(($p['help']??null)===true&&($p['helpRev']??null)===$cfg['helpRev']);
            if($prior==='help')ensure($phone===json_decode($r['data'],true)['phone'],409);
            $a+=['help'=>true,'helpRev'=>$cfg['helpRev']];
        }else ensure($prior==='help'&&!$r['crm']&&$a['help']&&$a['helpRev']===$cfg['helpRev'],409);
        $state='help';$due=$now+600;$expires=$now+$cfg['ttl'];$result['saved']=true;
    }elseif($op==='cancel'){
        $state='cancelled';$a=['revoked'=>$now];$expires=$now+max(600,$cfg['ttl']);$result['cancelled']=true;
    }else{
        $warnings=[];$state='full';
        if($op==='submit'){
            $a['name']=limited($p['name']??'');ensure($a['name']!=='');
            $a['comment']=limited($p['comment']??'',6000);
            if($kind==='access')$a['section']=limited($p['section']??'Кабинет партнёра',150);
            foreach(['source','medium','campaign','term','content'] as $k){
                $v=$p['utm']['utm_'.$k]??null;
                if(is_string($v)&&preg_match('/^[\p{L}\d._~-]{1,72}$/uD',$v)&&!preg_match('/\d{7}/',$v))$a['utm'][ucfirst($k)]=$v;
            }
        }else ensure($prior==='full'&&$r['created']>$now-86400,409);
        $a=array_replace($a,optionalData($p,$kind,$warnings));
        $a['warnings']=$warnings;
        $result=['accepted'=>true,'warnings'=>$warnings];
    }
    sql("INSERT INTO requests VALUES(?,?,?,?,?,?,?,?,?,?,?,NULL,'',?)
       ON CONFLICT(site,id) DO UPDATE SET seq=MAX(seq,excluded.seq),state=excluded.state,data=excluded.data,updated=excluded.updated,due=excluded.due,expires=excluded.expires",
       $site,$id,$owner,$kind,$seq,$state,j($a),$now,$now,$due,$expires,$test);
    $uncertain=sql('SELECT uncertain FROM jobs WHERE site=? AND id=?',$site,$id)->fetchColumn();
    if($state==='cancelled'&&empty($r['crm'])&&!$uncertain)sql('DELETE FROM jobs WHERE site=? AND id=?',$site,$id);
    else schedule($site,$id,$due);
    return $result;
}

final class CrmFail extends RuntimeException {}
function crm($method,$payload){
    if(LAB)return fakeCrm($method,$payload);
    $secret=trim((string)@file_get_contents(HOME.'/crm.key'));
    if(!preg_match('~^https://agioges\.bitrix24\.ru/rest/[0-9]+/[a-zA-Z0-9_-]+/$~D',$secret))throw new CrmFail('auth_config');
    $ch=curl_init($secret.$method.'.json');
    curl_setopt_array($ch,[CURLOPT_RETURNTRANSFER=>true,CURLOPT_POST=>true,CURLOPT_HTTPHEADER=>['Content-Type: application/json','Accept: application/json'],CURLOPT_POSTFIELDS=>j($payload),CURLOPT_CONNECTTIMEOUT=>4,CURLOPT_TIMEOUT=>12]);
    $reply=curl_exec($ch);$status=curl_getinfo($ch,CURLINFO_RESPONSE_CODE);
    $a=json_decode((string)$reply,true);
    if($status!==200||!isset($a['result'])){
        $err=$a['error']??'http_'.$status;
        throw new CrmFail(preg_match('/^[A-Za-z0-9_-]{1,60}$/D',(string)$err)?$err:'crm_failure');
    }
    return $a['result'];
}
function findLead($r){
    $res=crm('crm.item.list',['entityTypeId'=>1,'select'=>['id','originId','originatorId'],'filter'=>['=originatorId'=>SYSTEM,'=originId'=>$r['id']]]);
    if(!isset($res['items'])||count($res['items'])>1)return -1;
    if(!$res['items'])return 0;
    $x=$res['items'][0];
    return $x['originatorId']===SYSTEM&&$x['originId']===$r['id']?(int)$x['id']:-1;
}
function asText($v){return strtr((string)$v,['<'=>'‹','>'=>'›','['=>'［',']'=>'］']);}
function titleFor($r,$a){
    $prefix=($r['test']?'TEST · ':'').($r['kind']==='retail'?'Secretum':'Secretum PRO').' · ';
    $topic=match($r['kind']){
        'video'=>'Запрос видео','access'=>'Доступ в кабинет',
        'project'=>isset($a['egger'])?'Проект EGGER':'Расчёт проекта',
        default=>empty($a['photoId'])?'Расчёт стоимости':'Расчёт по фото '.$a['photoId']};
    return $prefix.($r['state']==='help'?'Нужна помощь с заявкой':$topic);
}
function notes($r,$a){
    if($r['state']==='cancelled')return 'Просьба отозвана, не связываться по ней';
    $lines=[$r['site'].' · '.titleFor($r,$a)];
    if($r['state']==='help')$lines[]='Клиент попросил связаться, если не закончит заявку';
    $lines[]='Канал — '.CHANNELS[$a['channel']];
    if($r['kind']==='video'&&$a['channel']==='phone')$lines[]='При звонке уточнить способ передачи видео';
    foreach(['section'=>'Раздел','photoId'=>'Фото','finish'=>'Отделка','link'=>'Проект','comment'=>'Комментарий'] as $k=>$label)if(!empty($a[$k]))$lines[]=$label.' — '.asText($a[$k]);
    if(isset($a['egger'])){
        $e=$a['egger'];$lines[]='EGGER '.$e['code'].' '.$e['structure'].' · '.$e['name'].' · '.$e['widthMm'].' × '.$e['heightMm'].' мм';
        if($e['room']===3)$lines[]='Единый декор · панели '.$e['wallCode'].' '.$e['wallStructure'];
        $lines[]='Конфигурация '.j($e);
    }
    if($r['test'])$lines[]='TEST. Контроль интеграции. Не звонить и не писать.';
    return implode("\n",$lines);
}
function fieldsFor($r,$a,$source){
    $fm=[['typeId'=>'PHONE','valueType'=>'WORK','value'=>$a['phone']]];
    if(!empty($a['email']))$fm[]=['typeId'=>'EMAIL','valueType'=>'WORK','value'=>$a['email']];
    $f=['title'=>titleFor($r,$a),'assignedById'=>OWNER,'stageId'=>START_STAGE,'opened'=>'N','sourceId'=>$source,
        'sourceDescription'=>$r['site'].' · '.$r['kind'],'originatorId'=>SYSTEM,'originId'=>$r['id'],'comments'=>notes($r,$a),'fm'=>$fm];
    if(!empty($a['name']))$f['name']=asText($a['name']);
    foreach($a['utm']??[] as $k=>$v)$f['utm'.$k]=$v;
    return $f;
}
function appendNote(int $id,string $tag,string $text,array $files=[]):int{
    $params=['ENTITY_ID'=>$id,'ENTITY_TYPE'=>'lead'];
    $rows=crm('crm.timeline.comment.list',['filter'=>$params,'select'=>['ID','COMMENT'],'order'=>['ID'=>'DESC']]);
    foreach($rows as $c)if(str_contains($c['COMMENT']??'',$tag))return (int)$c['ID'];
    $fields=$params+['COMMENT'=>$text."\n".$tag];
    if($files)$fields['FILES']=$files;
    $rid=(int)crm('crm.timeline.comment.add',['fields'=>$fields]);
    if(!$rid)throw new CrmFail('timeline');
    return $rid;
}
function sourceId(){
    if(LAB)return 'WEB';
    $meta=readJson(HOME.'/schema.json');
    if(empty($meta['source'])||empty($meta['checked']))throw new CrmFail('review_source');
    return $meta['source'];
}
function manual($site,$id,$why):void{
    sql('UPDATE jobs SET run=0,reason=? WHERE site=? AND id=?','review_'.$why,$site,$id);
}
function receipt($id){
    return crm('crm.item.get',['entityTypeId'=>1,'id'=>(int)$id])['item'];
}
function dispatch($site,$id):void{
    $now=nowS();$r=requestRow($site,$id);
    $job=sql('SELECT * FROM jobs WHERE site=? AND id=?',$site,$id)->fetch();
    if(!$r||!$job||!$job['run']||$job['run']>$now||$r['due']>$now)return;
    $a=json_decode($r['data'],true,32,JSON_THROW_ON_ERROR);
    $lead=(int)$r['crm'];$state=$r['state'];$remote=$r['remote'];
    $digest=$state.':'.substr(hash('sha256',$r['data']),0,16);
    try{
        if(!$lead){
            if($state==='help'){
                $c=settings($site,(bool)$r['test']);
                if(!$c['assist']||empty($a['consent'])||empty($a['help'])||$c['rev']!==$a['rev']||$c['helpRev']!==$a['helpRev']||$r['expires']<$now){manual($site,$id,'assist_off');return;}
            }
            $source=sourceId();
            $lead=findLead($r);
            if($lead<0){manual($site,$id,'ambiguous');return;}
            if(!$lead){
                if($job['uncertain']){manual($site,$id,'no_receipt');return;}
                if($state==='cancelled'){sql('DELETE FROM jobs WHERE site=? AND id=?',$site,$id);return;}
                $f=fieldsFor($r,$a,$source);
                // Durable fence: after a crash only reconcile this ID, never blindly add.
                sql("UPDATE jobs SET uncertain=1,reason='add_pending' WHERE site=? AND id=?",$site,$id);
                $added=crm('crm.item.add',['entityTypeId'=>1,'fields'=>$f]);
                $lead=(int)($added['item']['id']??0);
                if(!$lead)throw new CrmFail('no_add_id');
                $remote=$digest;
            }
            atom(function()use($lead,$site,$id,$remote){
                sql('UPDATE requests SET crm=?,remote=? WHERE site=? AND id=?',$lead,$remote,$site,$id);
                sql("UPDATE jobs SET uncertain=0,reason='' WHERE site=? AND id=?",$site,$id);
            });
        }
        $item=receipt($lead);
        if(($item['originId']??'')!==$id||($item['originatorId']??'')!==SYSTEM){manual($site,$id,'identity');return;}
        if($state==='cancelled'){
            if($remote!==$digest)appendNote($lead,'S-'.substr($id,0,10).'-'.$digest,notes($r,$a));
        }else{
            if(in_array($item['stageId']??'',['CONVERTED','JUNK','UC_6FP435','UC_1IJV7R','UC_2FKFOZ'],true)||in_array($item['stageSemanticId']??'',['S','F'],true)){
                manual($site,$id,'closed');return;
            }
            if($remote!==$digest){
                $fields=fieldsFor($r,$a,sourceId());$update=[];
                if(empty($item['name'])&&isset($fields['name']))$update['name']=$fields['name'];
                $prevTitle=$item['title']??'';
                if($prevTitle===''||str_contains($prevTitle,'Нужна помощь с заявкой'))$update['title']=$fields['title'];
                $existing=$item['fm']??[];$add=[];
                foreach($fields['fm'] as $entry){
                    $found=false;
                    foreach($existing as $x)if($entry['typeId']===($x['typeId']??'')&&$entry['value']===$x['value'])$found=true;
                    if(!$found)$add[]=$entry;
                }
                if($add)$update['fm']=array_merge(array_map(fn($x)=>array_intersect_key($x,array_flip(['id','typeId','valueType','value'])),$existing),$add);
                foreach($fields as $k=>$v)if(str_starts_with($k,'utm')&&empty($item[$k]))$update[$k]=$v;
                // Do not write to managers' free text, stage, responsible employee or source.
                if($update)crm('crm.item.update',['entityTypeId'=>1,'id'=>$lead,'fields'=>$update]);
                if(($item['comments']??'')!==$fields['comments']||$remote!==''){
                    $text=$fields['comments'].(!empty($a['name'])?"\nИмя — ".asText($a['name']):'');
                    appendNote($lead,'S-'.substr($id,0,10).'-'.$digest,$text);
                }
            }
        }
        sql('UPDATE requests SET remote=? WHERE site=? AND id=?',$digest,$site,$id);
        foreach(sql('SELECT hash,name,bytes FROM files WHERE site=? AND id=? AND sent=0',$site,$id)->fetchAll() as $file){
            $fid=appendNote($lead,'F-'.substr($file['hash'],0,24),'Файл проекта · '.asText($file['name']),[[$file['name'],base64_encode($file['bytes'])]]);
            $c=crm('crm.timeline.comment.get',['id'=>$fid]);
            if(empty($c['FILES'])){manual($site,$id,'verify_file');return;}
            sql('UPDATE files SET sent=? WHERE site=? AND id=? AND hash=?',$fid,$site,$id,$file['hash']);
        }
        sql('DELETE FROM jobs WHERE site=? AND id=?',$site,$id);
    }catch(Throwable $e){
        $n=(int)$job['tries']+1;$reason=$e instanceof CrmFail?$e->getMessage():'internal';
        sql('UPDATE jobs SET tries=?,run=?,reason=? WHERE site=? AND id=?',$n,$n>=12?0:$now+min(3600,60*2**min(6,$n-1)),$reason,$site,$id);
    }
}
function handle($site,$owner,$cfg,$payload,$file=null):array{
    return locked(function()use($site,$owner,$cfg,$payload,$file){
        $answer=atom(fn()=>acceptRequest($site,$owner,$cfg,$payload,$file));
        if(!empty($answer['accepted'])||!empty($answer['attached'])||!empty($answer['cancelled'])){
            try{dispatch($site,$payload['id']);}catch(Throwable){}
        }
        return $answer+['ok'=>true];
    });
}
function sweep():void{
    $now=nowS();
    locked(function()use($now){
        sql('DELETE FROM limits WHERE period<?',$now-7200);
        // Keep only an opaque tombstone to reject old requests. Expire phone, consent, session and contact data.
        $expired=sql("SELECT site,id FROM requests WHERE expires>0 AND expires<=? AND state IN ('cancelled','help')",$now)->fetchAll();
        foreach($expired as $x)atom(function()use($x){
            sql("UPDATE requests SET data='{}',state='expired',owner='',expires=0 WHERE site=? AND id=?",$x['site'],$x['id']);
            manual($x['site'],$x['id'],'expired');
        });
        sql("DELETE FROM requests WHERE state='expired' AND updated<? AND NOT EXISTS(SELECT 1 FROM jobs WHERE jobs.site=requests.site AND jobs.id=requests.id)",$now-172800);
    });
    foreach(sql('SELECT site,id FROM jobs WHERE run>0 AND run<=? ORDER BY run LIMIT 12',$now)->fetchAll() as $job)
        locked(fn()=>dispatch($job['site'],$job['id']));
}
function queueReport(){
    $now=nowS();
    return ['at'=>gmdate('c',$now),'total'=>(int)sql('SELECT count(*) FROM requests')->fetchColumn(),
        'accepted'=>(int)sql("SELECT count(*) FROM requests WHERE state='full'")->fetchColumn(),
        'linked'=>(int)sql('SELECT count(*) FROM requests WHERE crm IS NOT NULL')->fetchColumn(),
        'attachments'=>(int)sql('SELECT count(*) FROM files WHERE sent!=0')->fetchColumn(),
        'pending'=>(int)sql('SELECT count(*) FROM jobs')->fetchColumn(),
        'review'=>sql('SELECT site,id,tries,reason,run FROM jobs WHERE run=0 OR run<? OR tries>0 ORDER BY run LIMIT 50',$now-120)->fetchAll()];
}

function answerJSON($data,int $code=200):never{
    http_response_code($code);echo j($data);exit;
}
function serveLead(string $site):never{
    header('Cache-Control: no-store, private');header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');header('Referrer-Policy: no-referrer');header('X-Robots-Tag: noindex');
    try{
        $origin='https://'.$site;
        if(!LAB){
            ensure(($_SERVER['HTTP_HOST']??'')===$site,403);
            ensure((!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off')||($_SERVER['HTTP_X_FORWARDED_PROTO']??'')==='https'||($_SERVER['SERVER_PORT']??'')==443,403);
        }else $origin='http://'.$_SERVER['HTTP_HOST'];
        $method=$_SERVER['REQUEST_METHOD'];
        ensure(in_array($method,['GET','POST'],true),405);
        $qa=false;
        if(isset($_SERVER['HTTP_X_CONTROL'])&&is_file(HOME.'/control.hash')&&time()-filemtime(HOME.'/control.hash')<900){
            $qa=hash_equals(trim(file_get_contents(HOME.'/control.hash')),hash('sha256',$_SERVER['HTTP_X_CONTROL']));
        }
        $cfg=settings($site,$qa);
        if(!$cfg['active'])answerJSON(['ok'=>false,'active'=>false],$method==='GET'?200:403);
        $salt=trim(file_get_contents(HOME.'/salt.key'));ensure(strlen($salt)===64,503);
        $cookie=LAB?'scLab':'__Host-scForm';
        $nonce=$_COOKIE[$cookie]??'';
        if(!preg_match('/^[a-f0-9]{64}$/D',$nonce)){
            ensure($method==='GET',403);$nonce=bin2hex(random_bytes(32));
            setcookie($cookie,$nonce,['path'=>'/','samesite'=>'Strict','secure'=>!LAB,'httponly'=>true]);
        }
        $owner=hash_hmac('sha256',$site.$nonce,$salt);
        $token=hash_hmac('sha256',$owner.'request',$salt);
        if($method==='GET'){
            $info=array_intersect_key($cfg,array_flip(['active','policy','consent','assist','rev','helpRev','max']));
            answerJSON($info+['ok'=>true,'token'=>$token]);
        }
        ensure(($_SERVER['HTTP_ORIGIN']??'')===$origin&&($_SERVER['HTTP_SEC_FETCH_SITE']??'same-origin')==='same-origin'&&hash_equals($token,$_SERVER['HTTP_X_SECRETUM']??''),403);
        ensure((int)($_SERVER['CONTENT_LENGTH']??0)<LIMIT+40000,413);
        if(!LAB)quota(hash_hmac('sha256',($_SERVER['REMOTE_ADDR']??'').$site,$salt),200,600);
        $multi=str_starts_with($_SERVER['CONTENT_TYPE']??'','multipart/form-data;');
        ensure($multi||str_starts_with($_SERVER['CONTENT_TYPE']??'','application/json'),415);
        $raw=$multi?($_POST['data']??''):file_get_contents('php://input',false,null,0,32001);
        ensure(is_string($raw)&&strlen($raw)<=32000,413);
        $p=json_decode($raw,true,20);
        ensure(is_array($p)&&(($p['op']??'')==='file')===$multi);
        answerJSON(handle($site,$owner,$cfg,$p,$_FILES['file']??null));
    }catch(Reject $e){answerJSON(['ok'=>false],$e->getCode());}
    catch(Throwable){answerJSON(['ok'=>false],503);}
}
function schema():array{
    $fields=crm('crm.item.fields',['entityTypeId'=>1])['fields'];
    $required=[];$missing=[];
    foreach($fields as $k=>$v)if(!empty($v['isRequired'])&&empty($v['isReadOnly']))$required[]=$k;
    foreach(['title','name','stageId','assignedById','originatorId','originId','fm','comments','sourceId','opened'] as $k)
        if(!isset($fields[$k])||$fields[$k]['isReadOnly'])$missing[]=$k;
    $sources=[];$first='';
    foreach(crm('crm.status.list',['filter'=>['ENTITY_ID'=>'STATUS']]) as $s)if($s['STATUS_ID']==='NEW')$first=$s['NAME'];
    for($i=0;$i<500;$i+=50){
        $list=crm('crm.status.list',['filter'=>['ENTITY_ID'=>'SOURCE'],'start'=>$i,'order'=>['ID'=>'ASC']]);
        foreach($list as $s)$sources[$s['STATUS_ID']]=$s['NAME'];
        if(count($list)<50)break;
    }
    $source='';
    foreach(['Сайт','Заявка с сайта','С сайта','Сайт Secretum','Secretum','Веб-сайт'] as $name){
        $id=array_search($name,$sources,true);
        if($id!==false&&$id!=='WEBFORM'){$source=$id;break;}
    }
    if(is_file(HOME.'/source.txt')){
        $choice=trim(file_get_contents(HOME.'/source.txt'));
        if(isset($sources[$choice])&&!in_array($sources[$choice],['DMP - лиды','Генератор продаж','DMP- панели','CRM-форма'],true)&&$choice!=='WEBFORM')$source=$choice;
    }
    return ['checked'=>!$missing&&!array_diff($required,['opened','name','title','assignedById','sourceId','stageId','fm'])&&$first==='Не обработан','missing'=>$missing,'required'=>$required,'source'=>$source,'sources'=>$sources];
}
function installRoutes():array{
    $base=dirname(HOME).'/www';
    $out=[];
    foreach(SITES as $site=>$forms){
        $root=$base.'/'.$site;
        if(!is_file($root.'/index.html')||is_link($root)||is_link($root.'/api')||is_link($root.'/api/leads'))throw new RuntimeException('root');
        $dir=$root.'/api/leads';
        if(!is_dir($dir)){
            $old=umask(0022);
            try{if(!mkdir($dir,0755,true))throw new RuntimeException('mkdir');}finally{umask($old);}
        }
        $stub="<?php\nrequire dirname(__DIR__,4).'/secretum-leads/queue.php';\nserveLead('".$site."');\n";
        $route=$dir.'/index.php';
        if(!file_exists($route)){
            $f=fopen($route,'x');if(!$f)throw new RuntimeException('stub');
            fwrite($f,$stub);fclose($f);chmod($route,0644);
        }
        $out[$site]=file_get_contents($route)===$stub;
    }
    return $out;
}
function worker():void{
    $lock=fopen(HOME.'/runner.lock','c+');if(!flock($lock,LOCK_EX|LOCK_NB))return;
    $result=['mode'=>'worker','utc'=>gmdate('c')];
    try{
        if(!file_exists(HOME.'/salt.key'))file_put_contents(HOME.'/salt.key',bin2hex(random_bytes(32)),LOCK_EX);
        db();
        if(!LAB){
            $result['routes']=installRoutes();
            if(!is_file(HOME.'/schema.json')||(is_file(HOME.'/source.txt')&&filemtime(HOME.'/source.txt')>filemtime(HOME.'/schema.json')))saveJson(HOME.'/schema.json',schema());
            $schema=readJson(HOME.'/schema.json');$result['source']=$schema['source'];$result['checked']=$schema['checked'];
        }
        foreach(SITES as $site=>$forms){$cfg=settings($site);$result['gates'][$site]=[$cfg['active'],(bool)$cfg['assist']];}
        sweep();$result['summary']=queueReport();
    }catch(Throwable $e){$result['error']=$e instanceof CrmFail?$e->getMessage():get_class($e);}
    saveJson(HOME.'/status.json',$result);
}
if(PHP_SAPI==='cli' && realpath($_SERVER['SCRIPT_FILENAME'])===__FILE__)worker();
