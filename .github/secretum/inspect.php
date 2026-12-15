<?php
// Restricted to the hosting account's command line. No customer data is queried.
declare(strict_types=1);
if (PHP_SAPI !== 'cli') exit;
ini_set('display_errors','0');
ini_set('log_errors','0');
umask(0077);
$base=__DIR__;
$report=$base.'/inspection.json';
if (file_exists($report)) exit;
$summary=['utc'=>gmdate('c'),'php'=>PHP_VERSION,'extensions'=>array_values(array_intersect(['curl','pdo_sqlite','fileinfo','mbstring','json','zip','gd','openssl'],get_loaded_extensions()))];
foreach (['file_uploads','upload_max_filesize','post_max_size','memory_limit','max_file_uploads'] as $s) $summary[$s]=ini_get($s);
foreach (['secretum.top','pro.secretum.top'] as $site) {
    $dir=dirname(__DIR__).'/www/'.$site;
    $summary[$site]=[is_file($dir.'/index.html'),is_writable($dir),is_dir($dir.'/api'),is_file($dir.'/api/leads/index.php')];
}
try {
    $db = new PDO('sqlite:'.$base.'/inspect.sqlite');
    $summary['sqlite']=$db->query('select sqlite_version()')->fetchColumn();
    $db=null;
    unlink($base.'/inspect.sqlite');
    $url=trim((string)@file_get_contents($base.'/crm.key'));
    if(!preg_match('~^https://agioges\.bitrix24\.ru/rest/[0-9]+/[a-zA-Z0-9_-]+/$~D',$url)) throw new RuntimeException('check config');
    chmod($base.'/crm.key',0600);
    function inspectCRM($method,$data){
        global $url;
        $h=curl_init($url.$method.'.json');
        curl_setopt_array($h,[CURLOPT_POST=>true,CURLOPT_HTTPHEADER=>['Content-Type: application/json'],CURLOPT_POSTFIELDS=>json_encode($data),CURLOPT_CONNECTTIMEOUT=>5,CURLOPT_TIMEOUT=>12,CURLOPT_RETURNTRANSFER=>true]);
        $answer=json_decode((string)curl_exec($h),true);
        if(!isset($answer['result'])) throw new RuntimeException($method.' '.(preg_replace('/[^a-zA-Z0-9_-]/','',$answer['error']??'HTTP_'.curl_getinfo($h,CURLINFO_RESPONSE_CODE))));
        return $answer['result'];
    }
    $fields=inspectCRM('crm.item.fields',['entityTypeId'=>1])['fields'];
    foreach($fields as $k=>$v){
        if(($v['isRequired']??false) && empty($v['isReadOnly'])) $summary['required'][]=$k;
        if(in_array($k,['assignedById','sourceId','statusId','stageId','originatorId','originId','fm','name','comments','title','webformId','utmSource'])) $summary['fields'][$k]=[$v['type'],!$v['isReadOnly']];
        if($v['type']==='file')$summary['files'][$k]=[$v['title'],$v['isMultiple']];
    }
    foreach(['STATUS','SOURCE'] as $entity){
        foreach(inspectCRM('crm.status.list',['filter'=>['ENTITY_ID'=>$entity]]) as $v) {
            if($entity==='STATUS' || preg_match('/сайт|secretum|web/i',$v['NAME'].' '.$v['STATUS_ID'])) $summary[$entity][$v['STATUS_ID']]=$v['NAME'];
        }
    }
    $summary['lookup']=count(inspectCRM('crm.item.list',['entityTypeId'=>1,'select'=>['id'],'filter'=>['=originatorId'=>'SECRETUM','=originId'=>'dry-'.bin2hex(random_bytes(16))]])['items']);
    $summary['done']=true;
} catch(Throwable $e) { $summary['blocked']=get_class($e)==='RuntimeException'?$e->getMessage():get_class($e); }
file_put_contents($report,json_encode($summary,JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE));
